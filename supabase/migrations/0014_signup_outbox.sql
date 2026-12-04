-- STEP 4: self-signup (college email domains / invite code), verified academics, outbox mail, rate limits.

alter table public.colleges
  add column email_domains text[] not null default '{}',
  add column invite_code text unique;
alter table public.students add column academics_verified bool not null default false;

update public.colleges set email_domains = '{sie.demo}', invite_code = 'SIE-2027' where code = 'SIE';
update public.colleges set email_domains = '{wit.demo}', invite_code = 'WIT-2027' where code = 'WIT';

-- Every mail the app sends (Resend when configured, else provider 'outbox' = recorded only). Phase 16 builds on this.
-- Service role only: bodies can hold sign-in links.
create table public.outbox (
  id uuid primary key default gen_random_uuid(),
  college_id uuid references public.colleges(id),
  to_email text not null,
  subject text not null,
  html text not null,
  status text not null default 'queued' check (status in ('queued','sent','failed')),
  provider text not null default 'outbox',
  provider_id text,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index on public.outbox (college_id, created_at desc);
alter table public.outbox enable row level security;

-- Fixed-window counters (service role only), e.g. public signup per IP.
create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security;

-- Atomically count one hit in the current window; returns the count including this hit.
create function public.hit_rate_limit(p_key text, p_window_sec int) returns int
language sql security definer set search_path = '' as $$
  insert into public.rate_limits (key, window_start, count)
  values (p_key, to_timestamp(floor(extract(epoch from now()) / p_window_sec) * p_window_sec), 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count;
$$;
revoke execute on function public.hit_rate_limit(text, int) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, int) to service_role;
