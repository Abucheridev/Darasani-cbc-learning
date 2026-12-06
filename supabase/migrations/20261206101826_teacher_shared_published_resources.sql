-- Allow authenticated teachers to read published resources from every teacher.
-- Existing owner-only management policy continues to restrict INSERT, UPDATE and DELETE.
create policy "Teachers can view published resources from all authors"
on public.learning_resources
for select
to authenticated
using (
  is_published = true
  and exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'teacher'
  )
);
