-- 0019's caller check read the JWT claims GUC, which outlives SET ROLE in a session. The active role is the
-- reliable signal: PostgREST runs user requests as authenticated/anon; service_role and psql are trusted.
-- (Body otherwise identical to 0019: SECURITY DEFINER, one is_staff() check instead of RLS per row.)
create or replace function public.verify_audit_chain(p_college uuid)
returns table (ok bool, total bigint, first_broken_id bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon')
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
