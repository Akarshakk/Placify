-- Cross-tenant leak + audit-chain tests. Run: npm run test:rls
-- Everything happens in one transaction that is rolled back: nothing persists.
-- Exits non-zero (psql ON_ERROR_STOP) if any assertion fails.
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
set client_min_messages = notice;

begin;

-- ── helpers (temp, rolled back) ───────────────────────────────────────
create function pg_temp.check(name text, passed bool) returns void language plpgsql as $$
begin
  if passed is not true then
    perform set_config('test.failures', (coalesce(nullif(current_setting('test.failures', true), ''), '0')::int + 1)::text, true);
  end if;
  raise notice '% %', case when passed then 'PASS' else 'FAIL' end, name;
end $$;

create function pg_temp.check_raises(name text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform pg_temp.check(name || ' (no error raised)', false);
exception when others then
  perform pg_temp.check(name || ' [' || sqlerrm || ']', true);
end $$;

-- Rows a role must never see: 0 rows, or no privilege at all (service-role-only tables).
create function pg_temp.check_hidden(name text, q text) returns void language plpgsql as $$
declare n bigint;
begin
  execute 'select count(*) from (' || q || ') x' into n;
  perform pg_temp.check(name, n = 0);
exception when insufficient_privilege then
  perform pg_temp.check(name || ' [no privilege]', true);
end $$;

-- Impersonate an API user: same as PostgREST does with a JWT.
create function pg_temp.login(uid uuid, r text, college uuid default null, univ uuid default null)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', uid, 'role', 'authenticated',
    'app_metadata', json_build_object('role', r, 'college_id', college, 'university_id', univ))::text, true);
  set local role authenticated;
end $$;

-- ── fixtures (as owner; RLS not applied) ──────────────────────────────
-- ids: university a0…01 | colleges c0…0a / c0…0b | companies e0…0a/0b | drives f0…0a/0b
-- users:officerA ..a1, studentA ..a2, studentA2 ..a3, officerB ..b1, studentB ..b2, recruiter ..c1, univ_admin ..d1
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'officer.a@test.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'student.a@test.local'),
  ('00000000-0000-0000-0000-0000000000a3', 'student.a2@test.local'),
  ('00000000-0000-0000-0000-0000000000b1', 'officer.b@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'student.b@test.local'),
  ('00000000-0000-0000-0000-0000000000c1', 'recruiter@test.local'),
  ('00000000-0000-0000-0000-0000000000d1', 'univ@test.local');

insert into public.universities (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Test University');
insert into public.colleges (id, university_id, name, code) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000001', 'College A', 'TEST-A'),
  ('c0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-000000000001', 'College B', 'TEST-B');

insert into public.profiles (id, role, college_id, university_id, full_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'officer',    'c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000001', 'Officer A'),
  ('00000000-0000-0000-0000-0000000000a2', 'student',    'c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000001', 'Student A'),
  ('00000000-0000-0000-0000-0000000000a3', 'student',    'c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000001', 'Student A2'),
  ('00000000-0000-0000-0000-0000000000b1', 'officer',    'c0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-000000000001', 'Officer B'),
  ('00000000-0000-0000-0000-0000000000b2', 'student',    'c0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-000000000001', 'Student B'),
  ('00000000-0000-0000-0000-0000000000c1', 'recruiter',  null,                                   null,                                   'Recruiter'),
  ('00000000-0000-0000-0000-0000000000d1', 'univ_admin', null,                                   'a0000000-0000-0000-0000-000000000001', 'Univ Admin');

insert into public.students (id, college_id, full_name, branch, outcome) values
  ('00000000-0000-0000-0000-0000000000a2', 'c0000000-0000-0000-0000-00000000000a', 'Student A',  'CSE', 'placed'),
  ('00000000-0000-0000-0000-0000000000a3', 'c0000000-0000-0000-0000-00000000000a', 'Student A2', 'CSE', null),
  ('00000000-0000-0000-0000-0000000000b2', 'c0000000-0000-0000-0000-00000000000b', 'Student B',  'CSE', null);

insert into public.companies (id, college_id, name) values
  ('e0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'Acme (A)'),
  ('e0000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'Beta (B)');
insert into public.recruiters (id, company_id) values
  ('00000000-0000-0000-0000-0000000000c1', 'e0000000-0000-0000-0000-00000000000a');

insert into public.skills (id, slug, name, category) values
  ('50000000-0000-0000-0000-000000000001', 'test-sql', 'Test SQL', 'backend');
insert into public.student_skills (college_id, student_id, skill_id, state) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-000000000001', 'verified'),
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-000000000001', 'claimed'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b2', '50000000-0000-0000-0000-000000000001', 'verified');

insert into public.drives (id, college_id, company_id, title) values
  ('f0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'e0000000-0000-0000-0000-00000000000a', 'Drive A'),
  ('f0000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'e0000000-0000-0000-0000-00000000000b', 'Drive B');
insert into public.eligibility_rules (id, college_id, drive_id, version, rule) values
  ('70000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-00000000000a', 1, '{"min_cgpa": 7}');
insert into public.applications (college_id, student_id, drive_id) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'f0000000-0000-0000-0000-00000000000a'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b2', 'f0000000-0000-0000-0000-00000000000b');

-- question bank: one global question and one college-B question, each with a secret
insert into public.questions (id, college_id, type, topic, content) values
  ('90000000-0000-0000-0000-000000000001', null, 'aptitude', 'quant', '{"question":"1+1?","options":["1","2","3","4"]}'),
  ('90000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'aptitude', 'quant', '{"question":"2+2?","options":["3","4","5","6"]}');
insert into public.question_secrets (question_id, college_id, answer) values
  ('90000000-0000-0000-0000-000000000001', null, '{"answerIndex":1,"explanation":"1+1=2"}'),
  ('90000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', '{"answerIndex":1,"explanation":"2+2=4"}');
select pg_temp.check_raises('questions.content rejects answer keys (CHECK constraint)',
  $q$insert into public.questions (type, content) values ('aptitude', '{"question":"x","answerIndex":0}')$q$);


-- Phase 16/18 tables: outbox, email_templates, recruiter_feedback, rate_limits, http_cache, invites, risk_scores visibility.
insert into public.outbox (college_id, to_email, subject, html) values
  ('c0000000-0000-0000-0000-00000000000a', 'x@a.test', 'A mail', '<p>secret link A</p>'),
  ('c0000000-0000-0000-0000-00000000000b', 'y@b.test', 'B mail', '<p>secret link B</p>');
insert into public.email_templates (college_id, name, subject, html) values
  ('c0000000-0000-0000-0000-00000000000b', 'test_b_only', 'B', '<p>B</p>');
insert into public.recruiter_feedback (college_id, application_id, recruiter_id, round, rating)
  select college_id, id, '00000000-0000-0000-0000-0000000000c1', 'HR', 4 from public.applications where student_id = '00000000-0000-0000-0000-0000000000a2';
insert into public.recruiter_feedback (college_id, application_id, recruiter_id, round, rating)
  select college_id, id, '00000000-0000-0000-0000-0000000000b1', 'HR', 2 from public.applications where student_id = '00000000-0000-0000-0000-0000000000b2';
insert into public.rate_limits (key, window_start, count) values ('test:rls', now(), 1);
insert into public.http_cache (key, status, body) values ('test:rls', 200, '{}');
insert into public.invites (college_id, company_id, token, status) values
  ('c0000000-0000-0000-0000-00000000000b', 'e0000000-0000-0000-0000-00000000000b', 'rls-test-token-b-000000', 'sent');
insert into public.risk_scores (college_id, student_id, prob_placed, band, notified_at) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 0.3, 'high', now()),
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 0.2, 'high', null);

-- ── tenant isolation: officer A ───────────────────────────────────────
select pg_temp.login('00000000-0000-0000-0000-0000000000a1', 'officer', 'c0000000-0000-0000-0000-00000000000a');
select pg_temp.check('officer A sees own college students (control)',
  (select count(*) from public.students where college_id = 'c0000000-0000-0000-0000-00000000000a') = 2);
select pg_temp.check('officer A sees 0 college B students',
  (select count(*) from public.students where college_id = 'c0000000-0000-0000-0000-00000000000b') = 0);
select pg_temp.check('officer A sees 0 college B student_skills',
  (select count(*) from public.student_skills where college_id = 'c0000000-0000-0000-0000-00000000000b') = 0);
select pg_temp.check('officer A sees 0 college B applications',
  (select count(*) from public.applications where college_id = 'c0000000-0000-0000-0000-00000000000b') = 0);
select pg_temp.check('officer A sees own college audit_log (control)',
  (select count(*) from public.audit_log where college_id = 'c0000000-0000-0000-0000-00000000000a') > 0);
select pg_temp.check('officer A sees 0 college B audit_log',
  (select count(*) from public.audit_log where college_id = 'c0000000-0000-0000-0000-00000000000b') = 0);
select pg_temp.check('officer A sees 0 rows of university rollup',
  (select count(*) from public.v_university_rollup) = 0);
select pg_temp.check('officer A sees global question_secrets',
  exists (select 1 from public.question_secrets where question_id = '90000000-0000-0000-0000-000000000001'));
select pg_temp.check('officer A sees 0 college B question_secrets',
  (select count(*) from public.question_secrets where college_id = 'c0000000-0000-0000-0000-00000000000b') = 0);
reset role;

-- ── student A ─────────────────────────────────────────────────────────
select pg_temp.login('00000000-0000-0000-0000-0000000000a2', 'student', 'c0000000-0000-0000-0000-00000000000a');
select pg_temp.check('student A sees own skills (control)',
  (select count(*) from public.student_skills where student_id = '00000000-0000-0000-0000-0000000000a2') = 1);
select pg_temp.check('student A sees 0 of student A2''s skills',
  (select count(*) from public.student_skills where student_id = '00000000-0000-0000-0000-0000000000a3') = 0);
select pg_temp.check('student A sees only own students row',
  (select count(*) from public.students) = 1);
select pg_temp.check_raises('student cannot call log_audit',
  $q$select public.log_audit(null, null, 'user', 'x', 'x', null, null)$q$);
select pg_temp.check('student cannot insert audit_log rows (0 visible)',
  (select count(*) from public.audit_log) = 0);
select pg_temp.check('student sees global questions',
  exists (select 1 from public.questions where id = '90000000-0000-0000-0000-000000000001'));
select pg_temp.check('student sees 0 question_secrets', (select count(*) from public.question_secrets) = 0);
select pg_temp.check('no answer keys anywhere in questions.content visible to student',
  not exists (select 1 from public.questions where
    jsonb_path_exists(content, '$.**.answerIndex') or jsonb_path_exists(content, '$.**.hiddenTests')
    or jsonb_path_exists(content, '$.**.referenceSolution') or jsonb_path_exists(content, '$.**.rubric')));
select pg_temp.check_raises('student cannot write question_secrets',
  $q$insert into public.question_secrets (question_id, answer) values ('90000000-0000-0000-0000-00000000000b', '{}')$q$);
reset role;

-- ── recruiter: needs access AND consent ───────────────────────────────
select pg_temp.login('00000000-0000-0000-0000-0000000000c1', 'recruiter');
select pg_temp.check('recruiter without access sees 0 students', (select count(*) from public.students) = 0);
reset role;

insert into public.recruiter_access (college_id, recruiter_id, drive_id, approved_at) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'f0000000-0000-0000-0000-00000000000a', now());
select pg_temp.login('00000000-0000-0000-0000-0000000000c1', 'recruiter');
select pg_temp.check('recruiter with access but no consent sees 0 students', (select count(*) from public.students) = 0);
select pg_temp.check('recruiter sees the drive it has access to', (select count(*) from public.drives) = 1);
reset role;

insert into public.share_consents (college_id, student_id, company_id, granted) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'e0000000-0000-0000-0000-00000000000a', true);
select pg_temp.login('00000000-0000-0000-0000-0000000000c1', 'recruiter');
select pg_temp.check('recruiter with access + consent sees exactly 1 student', (select count(*) from public.students) = 1);
select pg_temp.check('recruiter sees that student''s skills only', (select count(*) from public.student_skills) = 1);
select pg_temp.check('recruiter sees 0 question_secrets', (select count(*) from public.question_secrets) = 0);
reset role;

-- ── university admin ──────────────────────────────────────────────────
select pg_temp.login('00000000-0000-0000-0000-0000000000d1', 'univ_admin', null, 'a0000000-0000-0000-0000-000000000001');
select pg_temp.check('univ_admin sees 0 student rows', (select count(*) from public.students) = 0);
select pg_temp.check('univ_admin sees 0 student_skills rows', (select count(*) from public.student_skills) = 0);
select pg_temp.check('univ_admin rollup: college A = 2 students, 1 placed, 50% verified',
  exists (select 1 from public.v_university_rollup
          where college_id = 'c0000000-0000-0000-0000-00000000000a'
            and students = 2 and placed = 1 and verified_coverage_pct = 50.0));
select pg_temp.check('univ_admin rollup includes college B',
  exists (select 1 from public.v_university_rollup where college_id = 'c0000000-0000-0000-0000-00000000000b'));
reset role;

-- ── Phase 16/18 tables ────────────────────────────────────────────────
select pg_temp.login('00000000-0000-0000-0000-0000000000a1', 'officer', 'c0000000-0000-0000-0000-00000000000a');
select pg_temp.check_hidden('officer A sees no outbox rows (service role only)', 'select 1 from public.outbox');
select pg_temp.check_hidden('officer A sees no rate_limits', 'select 1 from public.rate_limits');
select pg_temp.check_hidden('officer A sees no http_cache', 'select 1 from public.http_cache');
select pg_temp.check_hidden('officer A sees 0 college B email_templates', $q$select 1 from public.email_templates where college_id = 'c0000000-0000-0000-0000-00000000000b'$q$);
select pg_temp.check('officer A sees the built-in templates', exists (select 1 from public.email_templates where college_id is null));
select pg_temp.check_hidden('officer A sees 0 college B recruiter_feedback', $q$select 1 from public.recruiter_feedback where college_id = 'c0000000-0000-0000-0000-00000000000b'$q$);
select pg_temp.check_hidden('officer A sees 0 college B invites', $q$select 1 from public.invites where college_id = 'c0000000-0000-0000-0000-00000000000b'$q$);
select pg_temp.check('officer A sees both college A risk scores', (select count(*) from public.risk_scores where college_id = 'c0000000-0000-0000-0000-00000000000a') = 2);
select pg_temp.check_raises('officer A cannot write a college B template',
  $q$insert into public.email_templates (college_id, name, subject, html) values ('c0000000-0000-0000-0000-00000000000b', 'x_evil', 's', 'h')$q$);
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000a2', 'student', 'c0000000-0000-0000-0000-00000000000a');
select pg_temp.check('student A sees own risk score once notified', (select count(*) from public.risk_scores) = 1);
select pg_temp.check_hidden('student A sees no outbox / invites / feedback / college templates',
  $q$select 1 from public.outbox union all select 1 from public.invites union all select 1 from public.recruiter_feedback
     union all select 1 from public.email_templates where college_id is not null$q$);
select pg_temp.check_raises('student cannot write email_templates',
  $q$insert into public.email_templates (college_id, name, subject, html) values ('c0000000-0000-0000-0000-00000000000a', 'x_evil', 's', 'h')$q$);
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000a3', 'student', 'c0000000-0000-0000-0000-00000000000a');
select pg_temp.check_hidden('student A2 sees no risk score before notification', 'select 1 from public.risk_scores');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000c1', 'recruiter');
select pg_temp.check('recruiter sees own feedback only', (select count(*) = 1 and bool_and(recruiter_id = '00000000-0000-0000-0000-0000000000c1') from public.recruiter_feedback));
select pg_temp.check_hidden('recruiter sees no outbox / invites / risk scores',
  'select 1 from public.outbox union all select 1 from public.invites union all select 1 from public.risk_scores');
reset role;

-- ── audit chain ───────────────────────────────────────────────────────
select public.log_audit('c0000000-0000-0000-0000-00000000000a', null, 'agent', 'TEST', 'test', '1', '{"n":1}');
select public.log_audit('c0000000-0000-0000-0000-00000000000a', null, 'agent', 'TEST', 'test', '2', '{"n":2}');
select public.log_audit('c0000000-0000-0000-0000-00000000000a', null, 'agent', 'TEST', 'test', '3', '{"n":3}');
select pg_temp.check('audit chain for college A verifies',
  (select ok and total >= 3 from public.verify_audit_chain('c0000000-0000-0000-0000-00000000000a')));
select pg_temp.check('audit chain for college B verifies',
  (select ok from public.verify_audit_chain('c0000000-0000-0000-0000-00000000000b')));
select pg_temp.check('row changes were audited (student_skills insert logged)',
  exists (select 1 from public.audit_log where entity = 'student_skills' and action = 'INSERT'
            and college_id = 'c0000000-0000-0000-0000-00000000000a'));
select pg_temp.check_raises('UPDATE on audit_log raises',
  $q$update public.audit_log set action = 'HACKED' where college_id = 'c0000000-0000-0000-0000-00000000000a'$q$);
select pg_temp.check_raises('DELETE on audit_log raises',
  $q$delete from public.audit_log where college_id = 'c0000000-0000-0000-0000-00000000000a'$q$);
select pg_temp.check_raises('UPDATE on eligibility_rules raises (immutable versions)',
  $q$update public.eligibility_rules set rule = '{}' where id = '70000000-0000-0000-0000-00000000000a'$q$);

-- verify_audit_chain is SECURITY DEFINER: only staff of that college (or a non-user caller) may run it.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1', 'officer', 'c0000000-0000-0000-0000-00000000000a');
select pg_temp.check('officer A verifies own chain (definer, one permission check)',
  (select ok and total >= 3 from public.verify_audit_chain('c0000000-0000-0000-0000-00000000000a')));
select pg_temp.check_raises('officer A cannot verify college B''s chain',
  $q$select * from public.verify_audit_chain('c0000000-0000-0000-0000-00000000000b')$q$);
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000a2', 'student', 'c0000000-0000-0000-0000-00000000000a');
select pg_temp.check_raises('student cannot verify the chain',
  $q$select * from public.verify_audit_chain('c0000000-0000-0000-0000-00000000000a')$q$);
reset role;

-- Tamper demo: only the table owner can switch the guard off. verify must then catch the edit.
alter table public.audit_log disable trigger audit_log_immutable;
update public.audit_log set payload = '{"n":999}'
 where college_id = 'c0000000-0000-0000-0000-00000000000a' and entity = 'test' and entity_id = '2';
alter table public.audit_log enable trigger audit_log_immutable;
select pg_temp.check('tampered row is detected by verify_audit_chain',
  (select not ok and first_broken_id = (select id from public.audit_log
     where college_id = 'c0000000-0000-0000-0000-00000000000a' and entity = 'test' and entity_id = '2')
   from public.verify_audit_chain('c0000000-0000-0000-0000-00000000000a')));

-- ── result ────────────────────────────────────────────────────────────
do $$
declare f int := coalesce(nullif(current_setting('test.failures', true), ''), '0')::int;
begin
  if f > 0 then raise exception '% assertion(s) FAILED', f; end if;
  raise notice 'ALL PASS';
end $$;

rollback;
