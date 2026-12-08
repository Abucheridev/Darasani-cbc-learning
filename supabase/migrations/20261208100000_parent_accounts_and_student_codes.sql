-- Parent accounts, unique student identifiers, and verified parent links.
alter table public.profiles
  add column if not exists student_code text;

create unique index if not exists profiles_student_code_key
  on public.profiles (student_code)
  where student_code is not null;

create or replace function public.assign_student_code()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  candidate text;
begin
  if new.role = 'student' and new.student_code is null then
    loop
      candidate := 'DRS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
      exit when not exists (
        select 1 from public.profiles p where p.student_code = candidate
      );
    end loop;
    new.student_code := candidate;
  end if;
  return new;
end;
$$;

drop trigger if exists assign_student_code_before_write on public.profiles;
create trigger assign_student_code_before_write
before insert or update of role, student_code on public.profiles
for each row execute function public.assign_student_code();

update public.profiles
set student_code = null
where role <> 'student' and student_code is not null;

update public.profiles
set student_code = 'DRS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
where role = 'student' and student_code is null;

create table if not exists public.parent_student_links (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  constraint parent_student_links_unique_pair unique (parent_id, student_id),
  constraint parent_student_links_distinct_users check (parent_id <> student_id)
);

-- This table already exists in Darasani; extend it without discarding its existing links.
alter table public.parent_student_links
  add column if not exists requested_at timestamptz not null default now(),
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.parent_student_links'::regclass
       and conname = 'parent_student_links_reviewed_by_fkey'
  ) then
    alter table public.parent_student_links
      add constraint parent_student_links_reviewed_by_fkey
      foreign key (reviewed_by) references public.profiles(id) on delete set null;
  end if;
end;
$$;

alter table public.parent_student_links enable row level security;
grant select, update on public.parent_student_links to authenticated;
revoke insert on public.parent_student_links from authenticated;

drop policy if exists "Parents and students can view their link requests" on public.parent_student_links;
drop policy if exists "Parents can request a student link" on public.parent_student_links;
drop policy if exists "Students can respond to their link requests" on public.parent_student_links;
drop policy if exists "Users can view their parent student links" on public.parent_student_links;
drop policy if exists "Students can review parent link requests" on public.parent_student_links;

create policy "Users can view their parent student links"
on public.parent_student_links for select to authenticated
using (parent_id = (select auth.uid()) or student_id = (select auth.uid()));

-- A user must not be able to promote their own account or alter their student identity.
create or replace function public.protect_profile_identity_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('request.jwt.claim.role', true) = 'authenticated' then
    new.role := old.role;
    new.username := old.username;
    new.grade := old.grade;
    new.student_code := old.student_code;
    new.email := old.email;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_identity_before_update on public.profiles;
create trigger protect_profile_identity_before_update
before update on public.profiles
for each row execute function public.protect_profile_identity_fields();

-- Extend the existing auth trigger to preserve the requested parent role.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  requested_role text;
  requested_grade text;
  safe_grade integer;
begin
  requested_role := lower(trim(coalesce(new.raw_user_meta_data ->> 'account_type', 'student')));
  if requested_role not in ('student', 'parent', 'teacher') then
    requested_role := 'student';
  end if;
  requested_grade := trim(coalesce(new.raw_user_meta_data ->> 'grade', ''));

  safe_grade := case
    when requested_role = 'student' and requested_grade ~ '^(6|7|8|9)$'
      then requested_grade::integer
    else null
  end;

  insert into public.profiles (id, full_name, username, email, role, grade)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), ''),
    case when requested_role = 'student'
      then nullif(lower(trim(new.raw_user_meta_data ->> 'username')), '')
      else null
    end,
    new.email,
    case when requested_role = 'teacher' then 'pending_teacher' else requested_role end,
    safe_grade
  )
  on conflict (id) do nothing;

  return new;
end;
$function$;

create or replace function public.request_student_link(p_student_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  v_student_id uuid;
  student_name text;
  student_grade integer;
  link_row public.parent_student_links%rowtype;
begin
  if caller_id is null then
    raise exception 'Please sign in to request a student connection.';
  end if;
  if not exists (
    select 1 from public.profiles p where p.id = caller_id and p.role = 'parent'
  ) then
    raise exception 'Only parent accounts can request student connections.';
  end if;

  select p.id, p.full_name, p.grade
    into v_student_id, student_name, student_grade
    from public.profiles p
   where p.student_code = upper(trim(coalesce(p_student_code, '')))
     and p.role = 'student';

  if v_student_id is null then
    raise exception 'No student was found for that code. Check the code and try again.';
  end if;

  insert into public.parent_student_links (parent_id, student_id, status, requested_at, reviewed_at, reviewed_by)
  values (caller_id, v_student_id, 'pending', now(), null, null)
  on conflict (parent_id, student_id) do update
    set status = 'pending', requested_at = now(), reviewed_at = null, reviewed_by = null
    where public.parent_student_links.status = 'rejected';

  select * into link_row
    from public.parent_student_links
   where parent_id = caller_id and student_id = v_student_id;

  return jsonb_build_object(
    'student_name', student_name,
    'grade', student_grade,
    'status', link_row.status
  );
end;
$$;

create or replace function public.get_parent_students()
returns table (
  student_id uuid,
  full_name text,
  grade integer,
  student_code text,
  linked_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare caller_id uuid := auth.uid();
begin
  if caller_id is null or not exists (
    select 1 from public.profiles p where p.id = caller_id and p.role = 'parent'
  ) then
    raise exception 'Parent account required.';
  end if;

  return query
  select p.id, p.full_name, p.grade, p.student_code, l.reviewed_at
    from public.parent_student_links l
    join public.profiles p on p.id = l.student_id
   where l.parent_id = caller_id and l.status = 'approved'
   order by p.full_name;
end;
$$;

create or replace function public.get_parent_link_requests()
returns table (student_name text, grade integer, status text, requested_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $body$
declare caller_id uuid := auth.uid();
begin
  if caller_id is null or not exists (
    select 1 from public.profiles p where p.id = caller_id and p.role = 'parent'
  ) then
    raise exception 'Parent account required.';
  end if;

  return query
  select p.full_name, p.grade, l.status, l.requested_at
    from public.parent_student_links l
    join public.profiles p on p.id = l.student_id
   where l.parent_id = caller_id
   order by l.requested_at desc;
end;
$body$;

create or replace function public.get_student_parent_requests()
returns table (id uuid, parent_name text, requested_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare caller_id uuid := auth.uid();
begin
  if caller_id is null or not exists (
    select 1 from public.profiles p where p.id = caller_id and p.role = 'student'
  ) then
    raise exception 'Student account required.';
  end if;

  return query
  select l.id, p.full_name, l.requested_at
    from public.parent_student_links l
    join public.profiles p on p.id = l.parent_id
   where l.student_id = caller_id and l.status = 'pending'
   order by l.requested_at desc;
end;
$$;

create or replace function public.review_parent_link_request(p_request_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare caller_id uuid := auth.uid();
begin
  if caller_id is null or not exists (
    select 1 from public.profiles p where p.id = caller_id and p.role = 'student'
  ) then
    raise exception 'Student account required.';
  end if;

  update public.parent_student_links
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_at = now(),
         reviewed_by = caller_id
   where id = p_request_id
     and student_id = caller_id
     and status = 'pending';

  if not found then
    raise exception 'This request is no longer available.';
  end if;
end;
$$;

revoke all on function public.request_student_link(text) from public, anon;
revoke all on function public.get_parent_students() from public, anon;
revoke all on function public.get_parent_link_requests() from public, anon;
revoke all on function public.get_student_parent_requests() from public, anon;
revoke all on function public.review_parent_link_request(uuid, boolean) from public, anon;
grant execute on function public.request_student_link(text) to authenticated;
grant execute on function public.get_parent_students() to authenticated;
grant execute on function public.get_parent_link_requests() to authenticated;
grant execute on function public.get_student_parent_requests() to authenticated;
grant execute on function public.review_parent_link_request(uuid, boolean) to authenticated;

drop policy if exists "Parents can read linked student practice attempts" on public.student_practice_attempts;
create policy "Parents can read linked student practice attempts"
on public.student_practice_attempts for select to authenticated
using (
  exists (
    select 1 from public.parent_student_links l
     where l.parent_id = (select auth.uid())
       and l.student_id = student_practice_attempts.student_id
       and l.status = 'approved'
  )
);
