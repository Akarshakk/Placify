-- All tables. Tenant tables carry college_id; global: universities, skills, market_trends, llm_cache.
-- Student-owned rows cascade when the student is deleted.

create table public.universities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.colleges (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities(id),
  name text not null,
  code text not null unique,
  tier int,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null,
  college_id uuid references public.colleges(id),          -- null for recruiter / univ_admin
  university_id uuid references public.universities(id),
  dept text,
  full_name text,
  email text,
  created_at timestamptz not null default now()
);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  name text not null,
  sector text,
  contact_name text,
  contact_email text,
  history jsonb,
  created_at timestamptz not null default now()
);

create table public.recruiters (
  id uuid primary key references public.profiles(id) on delete cascade,
  company_id uuid not null references public.companies(id),
  created_at timestamptz not null default now()
);

create table public.students (
  id uuid primary key references public.profiles(id) on delete cascade,
  college_id uuid not null references public.colleges(id),
  roll_no text,
  full_name text not null,
  dob date,
  branch text,
  batch int,
  cgpa numeric(4,2),
  active_backlogs int not null default 0,
  past_backlogs int not null default 0,
  pct_10 numeric,
  pct_12 numeric,
  gender text,
  category text,
  fairness_consent bool not null default false,
  target_role text,
  outcome public.outcome_type,
  ctc_lpa numeric,
  mentor_id uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (college_id, roll_no)
);

-- is_minor depends on today's date, so it can't be a generated column (those must be immutable).
-- PostgREST exposes this as a computed field: /students?select=*,is_minor
create function public.is_minor(s public.students) returns boolean
language sql stable set search_path = '' as $$
  select s.dob > current_date - interval '18 years'
$$;

create table public.skills (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  category public.skill_category not null,
  aliases text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.sources (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  student_id uuid not null references public.students(id) on delete cascade,
  type public.source_type not null,
  handle text,
  consent_on bool not null default false,
  owner_verified bool not null default false,
  ownership_code text,
  last_synced timestamptz,
  consent_granted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (student_id, type)
);

create table public.evidence (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  student_id uuid not null references public.students(id) on delete cascade,
  source_id uuid references public.sources(id) on delete set null,
  type public.evidence_type not null,
  title text,
  url text,
  meta jsonb,
  observed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.student_skills (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  student_id uuid not null references public.students(id) on delete cascade,
  skill_id uuid not null references public.skills(id),
  state public.skill_state not null default 'claimed',
  confidence numeric(3,2) check (confidence between 0 and 1),
  evidence_ids uuid[] not null default '{}',
  origin text,
  verified_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (student_id, skill_id)
);

create table public.skill_state_history (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  student_id uuid not null references public.students(id) on delete cascade,
  skill_id uuid not null references public.skills(id),
  from_state public.skill_state,
  to_state public.skill_state not null,
  reason text,
  evidence_id uuid references public.evidence(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.skill_state_history (student_id, skill_id);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  college_id uuid references public.colleges(id),          -- null = global bank
  type text not null check (type in ('aptitude','coding','interview')),
  role text,
  topic text,
  difficulty int,
  content jsonb not null,
  approved bool not null default true,
  created_at timestamptz not null default now()
);

create table public.mock_attempts (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  student_id uuid not null references public.students(id) on delete cascade,
  role text,
  aptitude_score int, aptitude_max int,
  coding_score int, coding_max int,
  interview_score int, interview_max int,
  weak_topics text[] not null default '{}',
  report jsonb,
  status text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.learning_paths (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  student_id uuid not null references public.students(id) on delete cascade,
  role text,
  graph jsonb,
  status text,
  created_at timestamptz not null default now()
);

create table public.path_tasks (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  path_id uuid not null references public.learning_paths(id) on delete cascade,
  skill_id uuid references public.skills(id),
  kind text not null check (kind in ('study','practice','project','retest','quiz')),
  title text,
  resource_url text,
  status text not null default 'todo',
  evidence_id uuid references public.evidence(id) on delete set null,
  order_index int,
  created_at timestamptz not null default now()
);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  company_id uuid not null references public.companies(id),
  token text not null unique,
  status text not null default 'draft' check (status in ('draft','sent','clicked','accepted','declined')),
  proposed_slots jsonb,
  picked_slot timestamptz,
  sent_at timestamptz,
  clicked_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.jds (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  company_id uuid not null references public.companies(id),
  role text,
  text text,
  extracted jsonb,
  ctc_lpa numeric,
  created_at timestamptz not null default now()
);

create table public.drives (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  company_id uuid not null references public.companies(id),
  jd_id uuid references public.jds(id),
  title text,
  drive_date timestamptz,
  rounds jsonb,
  status text,
  active_rule_id uuid,                                      -- fk added below (circular with eligibility_rules)
  created_at timestamptz not null default now()
);

create table public.eligibility_rules (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  drive_id uuid not null references public.drives(id),
  version int not null,
  rule jsonb not null,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (drive_id, version)
);
alter table public.drives
  add constraint drives_active_rule_id_fkey foreign key (active_rule_id) references public.eligibility_rules(id);

create table public.eligibility_decisions (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  student_id uuid not null references public.students(id) on delete cascade,
  drive_id uuid not null references public.drives(id),
  rule_id uuid not null references public.eligibility_rules(id),
  rule_version int not null,
  inputs jsonb,
  eligible bool not null,
  failed_clauses jsonb,
  created_at timestamptz not null default now()
);

create table public.appeals (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  decision_id uuid not null references public.eligibility_decisions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  reason text not null,
  status public.approval_status not null default 'pending',
  resolved_by uuid references public.profiles(id),
  comment text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  student_id uuid not null references public.students(id) on delete cascade,
  drive_id uuid not null references public.drives(id),
  stage public.app_stage not null default 'applied',
  resume_url text,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (student_id, drive_id)
);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  application_id uuid not null references public.applications(id) on delete cascade,
  ctc_lpa numeric,
  accepted bool,
  created_at timestamptz not null default now()
);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  type text not null,
  payload jsonb,
  proposed_by text,                                         -- agent name
  status public.approval_status not null default 'pending',
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);

create table public.risk_scores (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  student_id uuid not null references public.students(id) on delete cascade,
  prob_placed numeric,
  band text,
  reasons jsonb,
  model_version text,
  approval_id uuid references public.approvals(id),
  notified_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.market_trends (
  id uuid primary key default gen_random_uuid(),
  skill_id uuid not null references public.skills(id),
  month date not null,
  demand_pct numeric,
  source text,
  created_at timestamptz not null default now()
);

create table public.workshops (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  skill_id uuid references public.skills(id),
  title text,
  date date,
  before_pct numeric,
  after_pct numeric,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text,
  link text,
  read bool not null default false,
  created_at timestamptz not null default now()
);

create table public.recruiter_access (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  recruiter_id uuid not null references public.recruiters(id) on delete cascade,
  drive_id uuid not null references public.drives(id),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (recruiter_id, drive_id)
);

create table public.share_consents (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  student_id uuid not null references public.students(id) on delete cascade,
  company_id uuid not null references public.companies(id),
  granted bool not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (student_id, company_id)
);

create table public.profile_views (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id),
  recruiter_id uuid not null references public.recruiters(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigserial primary key,
  college_id uuid,
  actor_id uuid,
  actor_type text not null check (actor_type in ('user','agent','system')),
  action text not null,
  entity text not null,
  entity_id text,
  payload jsonb,
  prev_hash text,
  hash text,
  created_at timestamptz not null default now()
);
create index on public.audit_log (college_id, id);           -- chain walk + per-college lookups

create table public.llm_cache (
  key text primary key,
  response jsonb not null,
  created_at timestamptz not null default now()
);

-- Indexes on every college_id / student_id / drive_id column.
do $$
declare c record;
begin
  for c in
    select table_name, column_name from information_schema.columns
    where table_schema = 'public'
      and column_name in ('college_id','student_id','drive_id')
      and table_name <> 'audit_log'
      and table_name in (select tablename from pg_tables where schemaname = 'public')
  loop
    execute format('create index on public.%I (%I)', c.table_name, c.column_name);
  end loop;
end $$;

-- updated_at maintenance.
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger set_updated_at before update on public.student_skills for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.applications   for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.share_consents for each row execute function public.set_updated_at();

-- Append-only guard, reused by audit_log in 0003.
create function public.forbid_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% on %.% is not allowed (append-only)', tg_op, tg_table_schema, tg_table_name
    using errcode = 'insufficient_privilege';
end $$;

create trigger eligibility_rules_immutable before update on public.eligibility_rules
  for each row execute function public.forbid_change();
