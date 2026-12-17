-- Darasani private owner dashboard RPC.
-- Apply once to the Darasani Supabase project. The private function performs
-- the SUPER_ADMIN check; the public wrapper is SECURITY INVOKER and is only
-- executable by authenticated users.

create or replace function private.darasani_owner_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_roles ar
    where ar.user_id = auth.uid() and ar.role_name = 'SUPER_ADMIN'
      and coalesce((ar.permissions->>'owner')::boolean, false) = true
  ) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'overview', jsonb_build_object(
      'total_users', (select count(*) from public.profiles),
      'new_users_7d', (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
      'new_users_30d', (select count(*) from public.profiles where created_at >= now() - interval '30 days'),
      'students', (select count(*) from public.profiles where lower(role) = 'student'),
      'teachers', (select count(*) from public.profiles where lower(role) in ('teacher','pending_teacher')),
      'parents', (select count(*) from public.profiles where lower(role) = 'parent'),
      'total_payments', (select count(*) from public.payments),
      'successful_payments', (select count(*) from public.payments where lower(status) in ('successful','succeeded','completed','paid')),
      'pending_payments', (select count(*) from public.payments where lower(status) in ('pending','processing')),
      'failed_payments', (select count(*) from public.payments where lower(status) in ('failed','cancelled','canceled','rejected')),
      'revenue_kes', (select coalesce(sum(amount_kes),0) from public.payments where lower(status) in ('successful','succeeded','completed','paid')),
      'active_subscriptions', (select count(*) from public.subscriptions where lower(status) = 'active' and (expires_at is null or expires_at > now())),
      'expired_subscriptions', (select count(*) from public.subscriptions where lower(status) = 'expired' or expires_at <= now()),
      'learning_areas', (select count(*) from public.learning_areas),
      'published_learning_areas', (select count(*) from public.learning_areas where is_published),
      'topics', (select count(*) from public.topics),
      'published_topics', (select count(*) from public.topics where is_published),
      'questions', (select count(*) from public.questions),
      'published_questions', (select count(*) from public.questions where is_published),
      'learning_resources', (select count(*) from public.learning_resources),
      'practice_attempts', (select count(*) from public.student_practice_attempts),
      'assessments', (select count(*) from public.assessments),
      'ai_usage_records', (select count(*) from public.ai_usage)
    ),
    'recent_users', coalesce((
      select jsonb_agg(to_jsonb(u) order by u.created_at desc)
      from (
        select p.id, p.full_name, p.username, au.email, p.role, p.grade, p.created_at
        from public.profiles p
        left join auth.users au on au.id = p.id
        order by p.created_at desc limit 25
      ) u
    ), '[]'::jsonb),
    'recent_payments', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.created_at desc)
      from (
        select pay.id, pay.user_id, pr.full_name, au.email, pay.amount_kes, pay.provider,
               pay.transaction_reference, pay.status, pay.created_at
        from public.payments pay
        left join public.profiles pr on pr.id = pay.user_id
        left join auth.users au on au.id = pay.user_id
        order by pay.created_at desc limit 25
      ) p
    ), '[]'::jsonb),
    'recent_subscriptions', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.created_at desc)
      from (
        select sub.id, sub.user_id, pr.full_name, au.email, sub.status, sub.starts_at, sub.expires_at, sub.created_at
        from public.subscriptions sub
        left join public.profiles pr on pr.id = sub.user_id
        left join auth.users au on au.id = sub.user_id
        order by sub.created_at desc limit 25
      ) s
    ), '[]'::jsonb),
    'recent_activity', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.created_at desc)
      from (
        select id, actor_id, action, target_type, target_id, details, created_at
        from public.audit_logs order by created_at desc limit 30
      ) a
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke all on function private.darasani_owner_dashboard() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.darasani_owner_dashboard() to authenticated;

create or replace function public.darasani_owner_dashboard()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.darasani_owner_dashboard();
$$;

revoke all on function public.darasani_owner_dashboard() from public, anon;
grant execute on function public.darasani_owner_dashboard() to authenticated;
