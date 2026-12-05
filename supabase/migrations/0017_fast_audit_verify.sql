-- verify_audit_chain, set-based: every row stores prev_hash, so the chain holds iff each row's prev_hash equals the
-- previous row's hash (GENESIS for the first) and its own hash recomputes. Same result (first broken id) as the
-- row-by-row loop in 0003, without the per-row plpgsql overhead (61k rows: ~14 s → seconds).
create or replace function public.verify_audit_chain(p_college uuid)
returns table (ok bool, total bigint, first_broken_id bigint)
language sql stable set search_path = '' as $$
  with c as (
    select a.id,
           a.prev_hash is distinct from coalesce(lag(a.hash) over (order by a.id), 'GENESIS')
             or a.hash is distinct from public.audit_hash(a.prev_hash, a) as broken
    from public.audit_log a
    where a.college_id is not distinct from p_college
  )
  select min(id) filter (where broken) is null, count(*), min(id) filter (where broken) from c
$$;
