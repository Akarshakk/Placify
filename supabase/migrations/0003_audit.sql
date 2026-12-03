-- Tamper-evident audit log: one sha256 hash chain per college (college_id null = 'global' chain).
-- hash = sha256(prev_hash || canonical(row)); canonical = jsonb array text, created_at in UTC.

create function public.audit_hash(p_prev text, r public.audit_log) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(
    p_prev || jsonb_build_array(
      r.college_id, r.actor_id, r.actor_type, r.action, r.entity, r.entity_id, r.payload,
      to_char(r.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
    )::text,
    'sha256'), 'hex')
$$;

create function public.audit_log_chain() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Serialize writers per chain; the lock is held until commit.
  perform pg_advisory_xact_lock(hashtext(coalesce(new.college_id::text, 'global')));
  -- Take the id *after* the lock so id order == chain order even under concurrency.
  new.id := nextval(pg_get_serial_sequence('public.audit_log', 'id'));

  if new.college_id is null then
    select a.hash into new.prev_hash from public.audit_log a
     where a.college_id is null order by a.id desc limit 1;
  else
    select a.hash into new.prev_hash from public.audit_log a
     where a.college_id = new.college_id order by a.id desc limit 1;
  end if;

  new.prev_hash := coalesce(new.prev_hash, 'GENESIS');
  new.hash := public.audit_hash(new.prev_hash, new);
  return new;
end $$;

create trigger audit_log_chain before insert on public.audit_log
  for each row execute function public.audit_log_chain();

-- No UPDATE/DELETE for anyone, service role included. Tamper demo needs (as table owner):
--   alter table public.audit_log disable trigger audit_log_immutable;
create trigger audit_log_immutable before update or delete on public.audit_log
  for each row execute function public.forbid_change();

create function public.verify_audit_chain(p_college uuid)
returns table (ok bool, total bigint, first_broken_id bigint)
language plpgsql stable set search_path = '' as $$
declare
  r public.audit_log;
  expected text := 'GENESIS';
begin
  total := 0;
  for r in
    select * from public.audit_log a
    where a.college_id is not distinct from p_college
    order by a.id
  loop
    total := total + 1;
    if r.prev_hash is distinct from expected or r.hash is distinct from public.audit_hash(expected, r) then
      ok := false; first_broken_id := r.id;
      return next; return;
    end if;
    expected := r.hash;
  end loop;
  ok := true;
  return next;
end $$;

create function public.log_audit(
  p_college uuid, p_actor uuid, p_actor_type text, p_action text,
  p_entity text, p_entity_id text, p_payload jsonb
) returns bigint
language sql security definer set search_path = '' as $$
  insert into public.audit_log (college_id, actor_id, actor_type, action, entity, entity_id, payload)
  values (p_college, p_actor, p_actor_type, p_action, p_entity, p_entity_id, p_payload)
  returning id
$$;

-- Only server code (service role) and the trigger below may write audit rows.
revoke execute on function public.log_audit(uuid, uuid, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.log_audit(uuid, uuid, text, text, text, text, jsonb) to service_role;

-- Row-change auditing. SECURITY DEFINER so it can call log_audit on behalf of RLS-limited users.
create function public.audit_row_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  uid uuid := auth.uid();
begin
  perform public.log_audit(
    (r->>'college_id')::uuid, uid, case when uid is null then 'system' else 'user' end,
    tg_op, tg_table_name, r->>'id', jsonb_build_object('old', o, 'new', n));
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['student_skills','eligibility_rules','eligibility_decisions','appeals',
    'applications','offers','approvals','sources','share_consents','risk_scores']
  loop
    execute format('create trigger audit_row_change after insert or update or delete on public.%I
      for each row execute function public.audit_row_change()', t);
  end loop;
end $$;
