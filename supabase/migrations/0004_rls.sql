-- Row-level security. Identity comes from the JWT's app_metadata {role, college_id, university_id}
-- (set server-side; users can't edit app_metadata). The service role bypasses RLS: server agents use it.

create function public.auth_role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select nullif(auth.jwt() -> 'app_metadata' ->> 'role', '')::public.user_role
$$;

create function public.auth_college() returns uuid
language sql stable security definer set search_path = '' as $$
  select nullif(auth.jwt() -> 'app_metadata' ->> 'college_id', '')::uuid
$$;

create function public.auth_university() returns uuid
language sql stable security definer set search_path = '' as $$
  select nullif(auth.jwt() -> 'app_metadata' ->> 'university_id', '')::uuid
$$;

-- Officer/college_admin: whole college. dept_coord: whole college, but only students whose
-- branch = their profiles.dept (when the row belongs to a student, pass p_student).
create function public.is_staff(p_college uuid, p_student uuid default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_college = public.auth_college() and case public.auth_role()
    when 'officer' then true
    when 'college_admin' then true
    when 'dept_coord' then p_student is null or exists (
      select 1 from public.students s
      join public.profiles p on p.id = auth.uid()
      where s.id = p_student and s.branch = p.dept)
    else false end, false)
$$;

-- Recruiter sees a student only with BOTH: approved access to a drive at the student's college,
-- and the student's granted share consent for the recruiter's company.
create function public.recruiter_can_see(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.recruiters r
    join public.recruiter_access ra on ra.recruiter_id = r.id
    join public.students s on s.college_id = ra.college_id
    join public.share_consents sc on sc.student_id = s.id and sc.company_id = r.company_id and sc.granted
    where r.id = auth.uid() and s.id = p_student)
$$;

-- Enable RLS everywhere; RLS doesn't cover TRUNCATE, so take it away from API roles.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke truncate on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ── Global reference data ──────────────────────────────────────────────
create policy read_all on public.universities  for select to authenticated using (true);
create policy read_all on public.colleges      for select to authenticated using (true);
create policy read_all on public.skills        for select to authenticated using (true);
create policy read_all on public.market_trends for select to authenticated using (true);
create policy read_global on public.questions  for select to authenticated using (college_id is null);

-- ── Staff (officer, college_admin, dept_coord) ─────────────────────────
-- SELECT on every tenant table of their college; INSERT/UPDATE on workflow tables.
do $$
declare
  t text;
  pred text;
  writable text[] := array['drives','jds','companies','invites','eligibility_rules','eligibility_decisions',
    'approvals','applications','offers','workshops','questions','recruiter_access'];
begin
  for t in
    select c.table_name from information_schema.columns c
    join pg_tables p on p.schemaname = 'public' and p.tablename = c.table_name
    where c.table_schema = 'public' and c.column_name = 'college_id'
      and c.table_name not in ('audit_log', 'profiles', 'students')
  loop
    pred := case when exists (select 1 from information_schema.columns
                              where table_schema = 'public' and table_name = t and column_name = 'student_id')
            then 'public.is_staff(college_id, student_id)' else 'public.is_staff(college_id)' end;
    execute format('create policy staff_select on public.%I for select to authenticated using (%s)', t, pred);
    if t = any (writable) then
      execute format('create policy staff_insert on public.%I for insert to authenticated with check (%s)', t, pred);
      execute format('create policy staff_update on public.%1$I for update to authenticated using (%2$s) with check (%2$s)', t, pred);
    end if;
  end loop;
end $$;

create policy staff_select on public.students for select to authenticated
  using (public.is_staff(college_id, id));
create policy staff_select on public.profiles for select to authenticated
  using (public.is_staff(college_id));
create policy staff_select on public.recruiters for select to authenticated
  using (exists (select 1 from public.companies c where c.id = company_id and public.is_staff(c.college_id)));
-- Appeal resolution.
create policy staff_update on public.appeals for update to authenticated
  using (public.is_staff(college_id, student_id)) with check (public.is_staff(college_id, student_id));

create policy staff_select on public.audit_log for select to authenticated
  using (college_id = (select public.auth_college())
         and (select public.auth_role()) in ('officer', 'college_admin'));

-- ── Any logged-in user: own profile and notifications ─────────────────
create policy own_select on public.profiles      for select to authenticated using (id = (select auth.uid()));
create policy own_select on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy own_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke update on public.notifications from anon, authenticated;
grant update (read) on public.notifications to authenticated;          -- only the read flag

-- ── Student ────────────────────────────────────────────────────────────
create policy own_select on public.students for select to authenticated using (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['sources','evidence','student_skills','skill_state_history','mock_attempts',
    'learning_paths','applications','appeals','share_consents','eligibility_decisions']
  loop
    execute format('create policy own_select on public.%I for select to authenticated
      using (student_id = (select auth.uid()))', t);
  end loop;
end $$;

create policy own_select on public.path_tasks for select to authenticated
  using (exists (select 1 from public.learning_paths lp where lp.id = path_id and lp.student_id = (select auth.uid())));

-- Students browse their own college's drives to apply.
create policy student_select on public.drives    for select to authenticated
  using (college_id = (select public.auth_college()) and (select public.auth_role()) = 'student');
create policy student_select on public.jds       for select to authenticated
  using (college_id = (select public.auth_college()) and (select public.auth_role()) = 'student');
create policy student_select on public.companies for select to authenticated
  using (college_id = (select public.auth_college()) and (select public.auth_role()) = 'student');

-- Sources: students can't set owner_verified / ownership_code / last_synced (server-only).
create policy own_insert on public.sources for insert to authenticated
  with check (student_id = (select auth.uid()) and college_id = (select public.auth_college()));
create policy own_update on public.sources for update to authenticated
  using (student_id = (select auth.uid())) with check (student_id = (select auth.uid()));
revoke insert, update on public.sources from anon, authenticated;
grant insert (college_id, student_id, type, handle, consent_on, consent_granted_at) on public.sources to authenticated;
grant update (consent_on, consent_granted_at, revoked_at) on public.sources to authenticated;

create policy own_insert on public.share_consents for insert to authenticated
  with check (student_id = (select auth.uid()) and college_id = (select public.auth_college()));
create policy own_update on public.share_consents for update to authenticated
  using (student_id = (select auth.uid()))
  with check (student_id = (select auth.uid()) and college_id = (select public.auth_college()));

-- Appeals: only on own decisions, and a student can never resolve one.
create policy own_insert on public.appeals for insert to authenticated
  with check (student_id = (select auth.uid()) and college_id = (select public.auth_college())
    and status = 'pending' and resolved_by is null and resolved_at is null
    and exists (select 1 from public.eligibility_decisions d where d.id = decision_id and d.student_id = (select auth.uid())));
create policy own_update on public.appeals for update to authenticated
  using (student_id = (select auth.uid()) and status = 'pending')
  with check (student_id = (select auth.uid()) and status = 'pending' and resolved_by is null and resolved_at is null);

-- Applications: student may apply only if their latest eligibility decision for that drive is eligible,
-- and may only toggle between applied/withdrawn. Nobody re-points student_id/drive_id via the API.
create policy own_insert on public.applications for insert to authenticated
  with check (student_id = (select auth.uid()) and college_id = (select public.auth_college())
    and stage = 'applied'
    and (select d.eligible from public.eligibility_decisions d
         where d.student_id = (select auth.uid()) and d.drive_id = applications.drive_id
         order by d.created_at desc limit 1) is true);
create policy own_update on public.applications for update to authenticated
  using (student_id = (select auth.uid()) and stage in ('applied', 'withdrawn'))
  with check (student_id = (select auth.uid()) and stage in ('applied', 'withdrawn'));
revoke update on public.applications from anon, authenticated;
grant update (stage, resume_url) on public.applications to authenticated;

-- ── Recruiter ──────────────────────────────────────────────────────────
create policy own_select on public.recruiters       for select to authenticated using (id = (select auth.uid()));
create policy own_select on public.recruiter_access for select to authenticated using (recruiter_id = (select auth.uid()));
create policy recruiter_select on public.students       for select to authenticated using (public.recruiter_can_see(id));
create policy recruiter_select on public.student_skills for select to authenticated using (public.recruiter_can_see(student_id));
create policy recruiter_select on public.evidence       for select to authenticated using (public.recruiter_can_see(student_id));
create policy recruiter_select on public.drives for select to authenticated
  using (exists (select 1 from public.recruiter_access ra where ra.drive_id = drives.id and ra.recruiter_id = (select auth.uid())));
create policy recruiter_insert on public.profile_views for insert to authenticated
  with check (recruiter_id = (select auth.uid()) and public.recruiter_can_see(student_id)
    and college_id = (select s.college_id from public.students s where s.id = student_id));

-- ── Audit log & LLM cache ──────────────────────────────────────────────
-- audit_log: no write policies → writes only via log_audit()/triggers (security definer) or service role.
revoke insert, update, delete on public.audit_log from anon, authenticated;
-- llm_cache: RLS on with no policies, plus no grants → service role only.
revoke all on public.llm_cache from anon, authenticated;

-- ── University admin roll-up ───────────────────────────────────────────
-- Intentionally runs with the owner's rights (not security_invoker): univ_admin has no row access
-- to student tables, so the view aggregates on their behalf, filtered to their university.
create view public.v_university_rollup as
select c.id as college_id,
       c.name as college_name,
       count(s.id) as students,
       count(s.id) filter (where s.outcome = 'placed') as placed,
       round(100.0 * count(v.student_id) / nullif(count(s.id), 0), 1) as verified_coverage_pct
from public.colleges c
left join public.students s on s.college_id = c.id
left join (select distinct student_id from public.student_skills where state = 'verified') v on v.student_id = s.id
where c.university_id = public.auth_university()
  and public.auth_role() = 'univ_admin'
group by c.id, c.name;

revoke all on public.v_university_rollup from anon, authenticated;
grant select on public.v_university_rollup to authenticated;
