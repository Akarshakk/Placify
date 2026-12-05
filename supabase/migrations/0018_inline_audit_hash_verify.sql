-- verify_audit_chain: inline public.audit_hash's expression (a SQL function with SET search_path is never inlined, and
-- calling it per row was ~90% of the cost). MUST stay identical to audit_hash in 0003_audit.sql; the tamper test in
-- supabase/tests/tenant_isolation.sql and a verify after every test run catch any drift.
create or replace function public.verify_audit_chain(p_college uuid)
returns table (ok bool, total bigint, first_broken_id bigint)
language sql stable set search_path = '' as $$
  with c as (
    select a.id,
           a.prev_hash is distinct from coalesce(lag(a.hash) over (order by a.id), 'GENESIS')
             or a.hash is distinct from encode(extensions.digest(
                  a.prev_hash || jsonb_build_array(
                    a.college_id, a.actor_id, a.actor_type, a.action, a.entity, a.entity_id, a.payload,
                    to_char(a.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
                  )::text,
                  'sha256'), 'hex') as broken
    from public.audit_log a
    where a.college_id is not distinct from p_college
  )
  select min(id) filter (where broken) is null, count(*), min(id) filter (where broken) from c
$$;
