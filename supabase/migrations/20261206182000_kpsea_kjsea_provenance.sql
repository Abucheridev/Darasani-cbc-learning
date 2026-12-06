-- Dedicated national-assessment metadata and verified source provenance for Past Papers Library.
alter table public.past_papers
  add column if not exists assessment_type text not null default 'General',
  add column if not exists source_type text not null default 'independent',
  add column if not exists source_verified boolean not null default false,
  add column if not exists source_reference text,
  add column if not exists source_verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists source_verified_at timestamptz;

update public.past_papers
set assessment_type = case grade when 6 then 'KPSEA' when 9 then 'KJSEA' else 'General' end;

alter table public.past_papers
  drop constraint if exists past_papers_paper_type_check,
  drop constraint if exists past_papers_assessment_type_check,
  drop constraint if exists past_papers_grade_assessment_type_check,
  drop constraint if exists past_papers_source_type_check,
  drop constraint if exists past_papers_source_verification_check;

alter table public.past_papers
  add constraint past_papers_paper_type_check
    check (paper_type in ('Question Paper','Marking Scheme','Mock Examination','Revision Paper','Sample Assessment')),
  add constraint past_papers_assessment_type_check
    check (assessment_type in ('KPSEA','KJSEA','General')),
  add constraint past_papers_grade_assessment_type_check
    check (
      (grade = 6 and assessment_type = 'KPSEA') or
      (grade = 9 and assessment_type = 'KJSEA') or
      (grade in (7,8) and assessment_type = 'General')
    ),
  add constraint past_papers_source_type_check
    check (source_type in ('knec_official','independent')),
  add constraint past_papers_source_verification_check
    check (
      (source_type = 'independent' and source_verified = false) or
      (source_type = 'knec_official' and source_verified = true and nullif(trim(source_reference),'') is not null)
    );

create index if not exists past_papers_assessment_year_idx
  on public.past_papers (assessment_type, exam_year desc, learning_area_id);

create or replace function public.guard_past_paper_source_provenance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_admin boolean;
begin
  select exists (
    select 1 from public.admin_roles a where a.user_id = auth.uid()
  ) into v_is_admin;

  if not v_is_admin then
    if tg_op = 'INSERT' then
      if new.source_type <> 'independent' or new.source_verified then
        raise exception 'Only an administrator can designate KNEC-official material.';
      end if;
    elsif new.source_type is distinct from old.source_type
       or new.source_verified is distinct from old.source_verified
       or new.source_verified_by is distinct from old.source_verified_by
       or new.source_verified_at is distinct from old.source_verified_at then
      raise exception 'Only an administrator can change KNEC source verification.';
    end if;
  end if;

  if new.source_type = 'knec_official' then
    if not v_is_admin or not new.source_verified or nullif(trim(new.source_reference),'') is null then
      raise exception 'KNEC-official designation requires administrator verification and a source reference.';
    end if;
    new.source_verified_by := auth.uid();
    new.source_verified_at := now();
  else
    new.source_verified := false;
    new.source_verified_by := null;
    new.source_verified_at := null;
  end if;

  new.assessment_type := case new.grade when 6 then 'KPSEA' when 9 then 'KJSEA' else 'General' end;
  return new;
end;
$$;

drop trigger if exists guard_past_paper_source_provenance on public.past_papers;
create trigger guard_past_paper_source_provenance
before insert or update on public.past_papers
for each row execute function public.guard_past_paper_source_provenance();
