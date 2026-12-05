-- verify_audit_chain as SECURITY DEFINER with ONE permission check, instead of SECURITY INVOKER + RLS: under a user's
-- RLS client Postgres evaluated is_staff() on every audit row (66k rows: ~5-10 s through /api/audit/verify).
-- Who may verify a chain: staff of that college (officer, college_admin, dept_coord), or a non-user caller
-- (service role, psql). It only ever returns ok / total / first_broken_id, never row content.
create or replace function public.verify_audit_chain(p_college uuid)
returns table (ok bool, total bigint, first_broken_id bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') in ('authenticated', 'anon')
     and not coalesce(public.is_staff(p_college), false) then
    raise exception 'not allowed to verify this audit chain' using errcode = '42501';
  end if;
  return query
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
  select min(c.id) filter (where c.broken) is null, count(*), min(c.id) filter (where c.broken) from c;
end $$;
revoke execute on function public.verify_audit_chain(uuid) from public, anon;
grant execute on function public.verify_audit_chain(uuid) to authenticated, service_role;
