-- Phase 10: skill quiz attempts (10 MCQs; ≥ 70% → 'quiz' evidence). Mock attempts reuse mock_attempts.
-- Written by the API with the service role (grading needs question_secrets); students/staff read via RLS.
create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  student_id uuid not null references public.students(id) on delete cascade,
  skill_slug text not null,
  question_ids uuid[] not null,
  answers jsonb,
  score int,
  max int,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted')),
  evidence_id uuid references public.evidence(id) on delete set null,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.quiz_attempts (student_id, skill_slug);
alter table public.quiz_attempts enable row level security;
create policy own_select on public.quiz_attempts for select to authenticated using (student_id = (select auth.uid()));
create policy staff_select on public.quiz_attempts for select to authenticated using (public.is_staff(college_id, student_id));
revoke insert, update, delete on public.quiz_attempts from anon, authenticated;

create trigger audit_row_change after insert or update or delete on public.quiz_attempts
  for each row execute function public.audit_row_change();
