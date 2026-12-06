-- Past Papers Library: metadata, private PDF storage and role-scoped access.
create table if not exists public.past_papers (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 180),
  description text,
  grade smallint not null check (grade between 6 and 9),
  learning_area_id uuid not null references public.learning_areas(id) on delete restrict,
  topic_id uuid references public.topics(id) on delete set null,
  exam_year smallint not null check (exam_year between 2000 and 2100),
  term text check (term in ('Term 1','Term 2','Term 3','Annual','Other')),
  paper_type text not null check (paper_type in ('Question Paper','Marking Scheme','Mock Examination','Revision Paper')),
  related_paper_id uuid references public.past_papers(id) on delete set null,
  storage_path text not null unique,
  original_filename text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 15728640),
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists past_papers_filters_idx
  on public.past_papers (grade, learning_area_id, exam_year desc, paper_type, is_published);
create index if not exists past_papers_topic_idx on public.past_papers(topic_id);
create index if not exists past_papers_uploader_idx on public.past_papers(uploaded_by);

alter table public.past_papers enable row level security;

drop policy if exists "Read published past papers" on public.past_papers;
create policy "Read published past papers"
on public.past_papers for select to anon, authenticated
using (is_published = true);

drop policy if exists "Teachers manage own past papers" on public.past_papers;
create policy "Teachers manage own past papers"
on public.past_papers for all to authenticated
using (
  uploaded_by = auth.uid()
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
)
with check (
  uploaded_by = auth.uid()
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
);

drop policy if exists "Admins manage all past papers" on public.past_papers;
create policy "Admins manage all past papers"
on public.past_papers for all to authenticated
using (
  exists (select 1 from public.admin_roles a where a.user_id = auth.uid())
)
with check (
  exists (select 1 from public.admin_roles a where a.user_id = auth.uid())
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('past-papers', 'past-papers', false, 15728640, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 15728640, allowed_mime_types = array['application/pdf'];

drop policy if exists "Read published past paper files" on storage.objects;
create policy "Read published past paper files"
on storage.objects for select to authenticated
using (
  bucket_id = 'past-papers'
  and exists (
    select 1 from public.past_papers pp
    where pp.storage_path = name and pp.is_published = true
  )
);

drop policy if exists "Teachers upload own past paper files" on storage.objects;
create policy "Teachers upload own past paper files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'past-papers'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
);

drop policy if exists "Teachers delete own past paper files" on storage.objects;
create policy "Teachers delete own past paper files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'past-papers'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
);

drop policy if exists "Admins manage past paper files" on storage.objects;
create policy "Admins manage past paper files"
on storage.objects for all to authenticated
using (
  bucket_id = 'past-papers'
  and exists (select 1 from public.admin_roles a where a.user_id = auth.uid())
)
with check (
  bucket_id = 'past-papers'
  and exists (select 1 from public.admin_roles a where a.user_id = auth.uid())
);
