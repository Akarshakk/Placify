-- admin_reset_demo() v2: safe under pg-safeupdate (loaded for API sessions: DELETE/UPDATE need a WHERE).
-- Tenant tables + audit_log: TRUNCATE ... RESTART IDENTITY CASCADE.
-- colleges/universities: DELETE ... WHERE true, NOT truncate-cascade, because the global bank
-- (questions, question_secrets) references colleges and CASCADE would wipe it.
-- Untouched: skills, global questions + question_secrets, market_trends (the seed upserts trends by id).
-- Demo auth users are removed by scripts/seed.ts through the Auth admin API.

create or replace function public.admin_reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- TRUNCATE fires no row triggers, but pause auditing + immutability guards around it as belt and braces.
  -- All of this runs in one transaction: other sessions never observe the triggers disabled.
  perform public.admin_set_audit_triggers(false);
  alter table public.audit_log disable trigger audit_log_immutable;
  alter table public.eligibility_rules disable trigger eligibility_rules_immutable;

  truncate table
    public.audit_log, public.profile_views, public.share_consents, public.recruiter_access, public.notifications,
    public.risk_scores, public.approvals, public.workshops, public.offers, public.applications, public.appeals,
    public.eligibility_decisions, public.eligibility_rules, public.drives, public.jds, public.invites,
    public.path_tasks, public.learning_paths, public.mock_attempts, public.skill_state_history,
    public.student_skills, public.evidence, public.sources, public.students, public.recruiters,
    public.companies, public.profiles
  restart identity cascade;

  delete from public.questions where college_id is not null;   -- college-specific questions are tenant data (secrets cascade)
  delete from public.colleges where true;
  delete from public.universities where true;

  alter table public.eligibility_rules enable trigger eligibility_rules_immutable;
  alter table public.audit_log enable trigger audit_log_immutable;
  perform public.admin_set_audit_triggers(true);
end $$;

revoke execute on function public.admin_reset_demo() from public, anon, authenticated;
grant execute on function public.admin_reset_demo() to service_role;
