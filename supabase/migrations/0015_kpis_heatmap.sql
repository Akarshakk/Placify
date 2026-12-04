-- Phase 15: KPI and heatmap reads in SQL. Both are SECURITY INVOKER, so RLS scopes them to the caller:
-- staff see their college, dept_coord only their department.

-- Per-batch KPIs. Target-role skills live in data/roles.json, so the caller passes them in: {"<role slug>": ["<skill slug>", ...]}.
create function public.fn_kpis(p_role_skills jsonb)
returns table (
  batch int, students int, placed int, placement_rate numeric,
  verified_skill_coverage numeric, gap_closure_rate numeric,
  shortlisted int, offered int, shortlist_to_offer numeric, median_days_to_shortlist numeric,
  recruiters int, recruiter_engagement numeric)
language sql stable security invoker set search_path = '' as $$
with s as (
  select id, batch, outcome, target_role from public.students where batch is not null
),
-- student × skill required by their target role, with its current state
rs as (
  select s.id as student_id, s.batch, sk.id as skill_id, ss.state
  from s
  join lateral jsonb_array_elements_text(coalesce(p_role_skills -> s.target_role, '[]'::jsonb)) r(slug) on true
  join public.skills sk on sk.slug = r.slug
  left join public.student_skills ss on ss.student_id = s.id and ss.skill_id = sk.id
),
cov as (
  select batch, round(100 * avg(v), 1) as pct
  from (select student_id, batch, avg((state = 'verified')::int) as v from rs group by 1, 2) x
  group by 1
),
closed as (
  select rs.batch, count(distinct (h.student_id, h.skill_id)) as n
  from rs join public.skill_state_history h on h.student_id = rs.student_id and h.skill_id = rs.skill_id
  where h.to_state = 'verified' and h.created_at > now() - interval '90 days'
  group by 1
),
still_open as (
  select batch, count(*) filter (where state is distinct from 'verified') as n from rs group by 1
),
apps as (
  select s.batch,
    (select min((h ->> 'at')::timestamptz) from jsonb_array_elements(a.stage_history) h
      where h ->> 'stage' in ('shortlisted', 'test', 'interview', 'offer')) as short_at,
    a.created_at,
    a.stage in ('shortlisted', 'test', 'interview', 'offer')
      or exists (select 1 from jsonb_array_elements(a.stage_history) h where h ->> 'stage' in ('shortlisted', 'test', 'interview', 'offer')) as short,
    a.stage = 'offer' or exists (select 1 from public.offers o where o.application_id = a.id) as offered
  from public.applications a join s on s.id = a.student_id
  where a.stage <> 'withdrawn'
),
funnel as (
  select batch, count(*) filter (where short) as shortlisted, count(*) filter (where offered) as offered,
    percentile_cont(0.5) within group (order by extract(epoch from short_at - created_at) / 86400)
      filter (where short_at >= created_at) as median_days
  from apps group by 1
),
rec as (select count(distinct recruiter_id) as n from public.recruiter_access),
touch as (
  select s.batch, count(*) as n from public.profile_views v join s on s.id = v.student_id
  where v.viewed_at > now() - interval '30 days' group by 1
  union all
  select s.batch, count(*) from public.recruiter_feedback f
  join public.applications a on a.id = f.application_id join s on s.id = a.student_id
  where f.created_at > now() - interval '30 days' group by 1
),
eng as (select batch, sum(n) as n from touch group by 1)
select b.batch, b.students::int, b.placed::int,
  round(100.0 * b.placed / nullif(b.students, 0), 1),
  coalesce(cov.pct, 0),
  round(100.0 * coalesce(closed.n, 0) / nullif(coalesce(closed.n, 0) + coalesce(still_open.n, 0), 0), 1),
  coalesce(f.shortlisted, 0)::int, coalesce(f.offered, 0)::int,
  round(100.0 * f.offered / nullif(f.shortlisted, 0), 1),
  round(f.median_days::numeric, 1),
  rec.n::int,
  round(coalesce(eng.n, 0)::numeric / nullif(rec.n, 0), 2)
from (select batch, count(*) as students, count(*) filter (where outcome = 'placed') as placed from s group by 1) b
cross join rec
left join cov on cov.batch = b.batch
left join closed on closed.batch = b.batch
left join still_open on still_open.batch = b.batch
left join funnel f on f.batch = b.batch
left join eng on eng.batch = b.batch
order by b.batch
$$;

-- Skill × branch: % of the batch's students with the skill Verified, for the 25 skills the college's JDs ask for most.
create function public.fn_heatmap(p_batch int, p_branch text default null)
returns table (skill_slug text, skill_name text, demand_pct numeric, demand_rank int, branch text, students int, verified int, pct numeric)
language sql stable security invoker set search_path = '' as $$
with demand as (
  select x ->> 'slug' as slug, count(distinct j.id) as n
  from public.jds j cross join lateral jsonb_array_elements(coalesce(j.extracted -> 'skills', '[]'::jsonb)) x
  group by 1
),
total as (select greatest(count(*), 1) as n from public.jds),
top as (
  select sk.id, sk.slug, sk.name, round(100.0 * d.n / t.n, 1) as demand_pct, row_number() over (order by d.n desc, sk.slug) as rnk
  from demand d join public.skills sk on sk.slug = d.slug cross join total t
  order by d.n desc, sk.slug limit 25
),
cohort as (
  select id, branch from public.students
  where batch = p_batch and branch is not null and (p_branch is null or branch = p_branch)
),
size as (select branch, count(*) as n from cohort group by 1),
v as (
  select c.branch, ss.skill_id, count(*) as n
  from public.student_skills ss join cohort c on c.id = ss.student_id
  where ss.state = 'verified' and ss.skill_id in (select id from top)
  group by 1, 2
)
select top.slug, top.name, top.demand_pct, top.rnk::int, size.branch, size.n::int, coalesce(v.n, 0)::int,
  round(100.0 * coalesce(v.n, 0) / size.n, 1)
from top cross join size
left join v on v.branch = size.branch and v.skill_id = top.id
order by top.rnk, size.branch
$$;

revoke all on function public.fn_kpis(jsonb) from public, anon;
revoke all on function public.fn_heatmap(int, text) from public, anon;
grant execute on function public.fn_kpis(jsonb) to authenticated, service_role;
grant execute on function public.fn_heatmap(int, text) to authenticated, service_role;
