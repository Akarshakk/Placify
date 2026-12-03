-- Demo reset + bulk-seed helpers. Both are destructive/oversight-sensitive: SERVICE ROLE ONLY.

-- Toggle the row-change audit triggers (from 0003) for bulk seeding. The append-only guards
-- (audit_log_immutable, eligibility_rules_immutable) and the hash-chain trigger are never touched.
create function public.admin_set_audit_triggers(p_enabled bool) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select c.relname from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and t.tgname = 'audit_row_change'
  loop
    execute format('alter table public.%I %s trigger audit_row_change', r.relname,
                   case when p_enabled then 'enable' else 'disable' end);
  end loop;
end $$;

-- Wipe all tenant data, the audit log and demo auth users (*.demo). Keeps the global bank
-- (skills, global questions + secrets) and non-seed market_trends. TRUNCATE fires no row triggers,
-- so audit_log's UPDATE/DELETE guard stays on; row auditing is paused anyway in case of cascades.
create function public.admin_reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_set_audit_triggers(false);

  truncate table
    public.audit_log, public.profile_views, public.share_consents, public.recruiter_access, public.notifications,
    public.risk_scores, public.approvals, public.workshops, public.offers, public.applications, public.appeals,
    public.eligibility_decisions, public.eligibility_rules, public.drives, public.jds, public.invites,
    public.path_tasks, public.learning_paths, public.mock_attempts, public.skill_state_history,
    public.student_skills, public.evidence, public.sources, public.students, public.recruiters,
    public.companies, public.profiles
  restart identity;

  delete from public.questions where college_id is not null;      -- college-specific bank (secrets cascade)
  delete from public.colleges;
  delete from public.universities;
  delete from public.market_trends where source = 'seed';
  delete from auth.users where email like '%.demo';

  perform public.admin_set_audit_triggers(true);
end $$;

revoke execute on function public.admin_set_audit_triggers(bool) from public, anon, authenticated;
revoke execute on function public.admin_reset_demo() from public, anon, authenticated;
grant execute on function public.admin_set_audit_triggers(bool) to service_role;
grant execute on function public.admin_reset_demo() to service_role;
