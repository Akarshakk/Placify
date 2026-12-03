-- Split answer keys out of questions.content so students (who can read the global bank) never see them.
-- questions.content keeps student-safe fields only; answers/tests/rubrics live in question_secrets,
-- readable by officer/college_admin and the service role (grading). Field lists mirror src/lib/engines/questions.ts.

create table public.question_secrets (
  question_id uuid primary key references public.questions(id) on delete cascade,
  college_id uuid references public.colleges(id),          -- null = global bank (mirrors questions.college_id)
  answer jsonb not null,
  created_at timestamptz not null default now()
);
create index on public.question_secrets (college_id);

-- 1. Move secrets out of existing rows.
insert into public.question_secrets (question_id, college_id, answer)
select id, college_id, case type
    when 'aptitude'  then jsonb_build_object('answerIndex', content -> 'answerIndex', 'explanation', content -> 'explanation')
    when 'coding'    then jsonb_build_object('hiddenTests', content -> 'hiddenTests', 'referenceSolution', content -> 'referenceSolution')
    when 'interview' then jsonb_build_object('idealPoints', content -> 'idealPoints', 'rubric', content -> 'rubric')
  end
from public.questions
on conflict (question_id) do nothing;

-- 2. Keep only allow-listed, student-safe fields in content (unknown fields are dropped, not leaked).
update public.questions q
set content = coalesce((
  select jsonb_object_agg(k, v) from jsonb_each(q.content) as e(k, v)
  where k = any (case q.type
    when 'aptitude'  then array['id','topic','subtopic','difficulty','question','options']
    when 'coding'    then array['id','title','statement','inputFormat','outputFormat','constraints','tags','difficulty','roles','marks','sampleTests']
    when 'interview' then array['id','role','topic','question']
  end)), '{}'::jsonb);

-- 3. Never again: answer keys can't be written into questions.content (top level).
alter table public.questions add constraint questions_content_no_secrets
  check (not (content ?| array['answerIndex','explanation','hiddenTests','referenceSolution','idealPoints','rubric']));

-- 4. RLS: officer/college_admin read global + own-college rows. No student/recruiter/dept_coord access.
--    No write policies or grants → writes only via the service role.
alter table public.question_secrets enable row level security;
revoke all on public.question_secrets from anon, authenticated;
grant select on public.question_secrets to authenticated;

create policy staff_select on public.question_secrets for select to authenticated
  using ((select public.auth_role()) in ('officer', 'college_admin')
         and (college_id is null or college_id = (select public.auth_college())));
