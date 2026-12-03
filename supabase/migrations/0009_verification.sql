-- Phase 6: verification engine. Readable explanations on student_skills, expiry flags, and a set-based
-- expiry pass for the cron (no per-student recompute).

alter table public.student_skills
  add column explanation jsonb,
  add column expiring_soon bool not null default false,
  add column expiry_notified_for timestamptz;   -- expires_at we last warned the student about (once per skill per expiry)

-- verified → expired when expires_at has passed; refresh expiring_soon; return skills to warn about
-- (expiring within 30 days, not yet warned for this expires_at) and mark them warned.
create function public.expire_skills() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n_expired int;
  n_soon int;
  warn jsonb;
begin
  with ex as (
    update public.student_skills
       set state = 'expired', expiring_soon = false,
           explanation = coalesce(explanation, '{}'::jsonb) || jsonb_build_object('state', 'expired',
             'summary', 'Proof is older than 12 months; add fresh evidence to re-verify.')
     where state = 'verified' and expires_at <= now()
    returning college_id, student_id, skill_id
  ), hist as (
    insert into public.skill_state_history (college_id, student_id, skill_id, from_state, to_state, reason)
    select college_id, student_id, skill_id, 'verified', 'expired', 'newest evidence older than 12 months' from ex
    returning 1
  )
  select count(*) into n_expired from hist;

  update public.student_skills
     set expiring_soon = (state = 'verified' and expires_at < now() + interval '30 days')
   where expiring_soon is distinct from (state = 'verified' and expires_at < now() + interval '30 days');

  with w as (
    update public.student_skills ss
       set expiry_notified_for = ss.expires_at
     where ss.expiring_soon and ss.expiry_notified_for is distinct from ss.expires_at
    returning ss.student_id, ss.skill_id, ss.expires_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('student_id', w.student_id, 'skill', k.name, 'expires_at', w.expires_at)), '[]'::jsonb)
    into warn
  from w join public.skills k on k.id = w.skill_id;

  select count(*) into n_soon from public.student_skills where expiring_soon;
  return jsonb_build_object('expired', n_expired, 'expiringSoon', n_soon, 'warn', warn);
end $$;
revoke execute on function public.expire_skills() from public, anon, authenticated;
