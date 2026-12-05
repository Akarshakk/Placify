-- Phase 16: mail templates, .ics attachments on outbox rows, invite responses.

-- Templates: college_id null = built-in default (read by any staff); a college can add its own.
-- Placeholders: {{company}}, {{college}}, {{invite_link}}, {{contact}}, {{student}}, {{drive}}, {{detail}}, {{link}}.
create table public.email_templates (
  id uuid primary key default gen_random_uuid(),
  college_id uuid references public.colleges(id),
  name text not null,
  subject text not null,
  html text not null,
  created_at timestamptz not null default now()
);
create unique index on public.email_templates (coalesce(college_id, '00000000-0000-0000-0000-000000000000'::uuid), name);
alter table public.email_templates enable row level security;
create policy staff_select on public.email_templates for select to authenticated
  using (college_id is null or public.is_staff(college_id));
create policy staff_insert on public.email_templates for insert to authenticated with check (public.is_staff(college_id));
create policy staff_update on public.email_templates for update to authenticated using (public.is_staff(college_id)) with check (public.is_staff(college_id));

insert into public.email_templates (college_id, name, subject, html) values
  (null, 'invite', 'Campus placement invitation from {{college}}',
   '<p>Dear {{company}} team,</p><p>{{college}} invites you to hire from our upcoming batch. Pick a date that suits you (only clash-free dates are shown) and tell us the roles you are hiring for:</p><p><a href="{{invite_link}}">Choose a date</a></p><p>Questions? Reply to {{contact}}.</p>'),
  (null, 'slot_confirmed', '{{company}} at {{college}}: drive confirmed for {{detail}}',
   '<p>Dear {{company}} team,</p><p>Your campus drive at {{college}} is confirmed for <b>{{detail}}</b>. A calendar invite is attached.</p><p>Contact: {{contact}}</p>'),
  (null, 'shortlist', 'You are shortlisted: {{drive}}',
   '<p>Hi {{student}},</p><p>You have been shortlisted for <b>{{drive}}</b>. {{detail}}</p><p><a href="{{link}}">Open your drives</a></p>'),
  (null, 'offer', 'Offer from {{drive}}',
   '<p>Hi {{student}},</p><p>{{detail}}</p><p><a href="{{link}}">Accept or decline</a></p>'),
  (null, 'reminder', 'Reminder: {{drive}}',
   '<p>Hi {{student}},</p><p>{{detail}}</p><p><a href="{{link}}">Open Quasar</a></p>');

-- Outbox: optional attachments [{ filename, content_type, content }] (text, e.g. .ics), the template used,
-- and 'skipped' for addresses on reserved demo domains (.demo/.invalid/.test/example.*), which are never delivered.
alter table public.outbox add column attachments jsonb, add column template text;
alter table public.outbox drop constraint outbox_status_check;
alter table public.outbox add constraint outbox_status_check check (status in ('queued','sent','failed','skipped'));

-- Invites: what the company answered, the JD it pasted (if any) and the drive created on approval.
alter table public.invites add column response jsonb, add column jd_id uuid references public.jds(id),
  add column drive_id uuid references public.drives(id);
