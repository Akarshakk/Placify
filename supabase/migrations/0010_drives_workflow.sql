-- Phase 9: drive workflow. Application stage history (time-to-shortlist), recruiter feedback,
-- and officer edits stored with approval decisions.

-- ── applications.stage_history: [{stage, at, by}], appended by trigger on every stage change ──
alter table public.applications add column stage_history jsonb not null default '[]'::jsonb;

-- Backfill: applied at created_at, then the current stage at updated_at.
update public.applications
   set stage_history = jsonb_build_array(jsonb_build_object('stage', 'applied', 'at', created_at, 'by', null))
     || case when stage <> 'applied' then jsonb_build_array(jsonb_build_object('stage', stage, 'at', updated_at, 'by', null)) else '[]'::jsonb end
 where stage_history = '[]'::jsonb;

-- Insert with an empty history → one entry for the initial stage. Update that changes stage → append,
-- unless the writer set stage_history itself (restores, imports). Runs for every writer, so students
-- (who can only update stage/resume_url) still get their withdraw/re-apply recorded.
create function public.applications_stage_history() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.stage_history = '[]'::jsonb then
      new.stage_history := jsonb_build_array(jsonb_build_object('stage', new.stage, 'at', coalesce(new.created_at, now()), 'by', auth.uid()));
    end if;
  elsif new.stage is distinct from old.stage and new.stage_history is not distinct from old.stage_history then
    new.stage_history := old.stage_history || jsonb_build_object('stage', new.stage, 'at', now(), 'by', auth.uid());
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger applications_stage_history before insert or update on public.applications
  for each row execute function public.applications_stage_history();

-- ── recruiter_feedback: per-round rating from a recruiter with access to the drive ──
-- Written by the API with the service role after it checks recruiter_access; no client write policies.
create table public.recruiter_feedback (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  application_id uuid not null references public.applications(id) on delete cascade,
  recruiter_id uuid not null references public.profiles(id),
  round text not null,
  rating int not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);
create index on public.recruiter_feedback (application_id);
alter table public.recruiter_feedback enable row level security;
create policy staff_select on public.recruiter_feedback for select to authenticated using (public.is_staff(college_id));
create policy own_select on public.recruiter_feedback for select to authenticated using (recruiter_id = (select auth.uid()));
revoke insert, update, delete on public.recruiter_feedback from anon, authenticated;

-- ── approvals.payload_override: the officer's edited payload, kept next to the agent's proposal ──
alter table public.approvals add column payload_override jsonb;
