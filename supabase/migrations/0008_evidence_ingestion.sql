-- Phase 5: evidence ingestion. Upsert key on evidence, HTTP response cache, attestation columns,
-- private "evidence" storage bucket with per-student folders.

-- Seeded DSA evidence reused one profile URL for several skills; make those URLs unique per skill
-- so the (student_id, url) key can be created. (Seed now writes the same form.)
update public.evidence e set url = e.url || '#' || (e.meta ->> 'skill')
where e.url is not null and e.meta ? 'skill'
  and exists (select 1 from public.evidence d where d.student_id = e.student_id and d.url = e.url and d.id <> e.id);

-- Non-partial on purpose: NULL urls never conflict (NULLs are distinct), and PostgREST's
-- on_conflict=student_id,url can only infer a non-partial unique index.
create unique index evidence_student_url_key on public.evidence (student_id, url);

alter table public.evidence
  add column status text not null default 'accepted' check (status in ('accepted', 'pending_attestation', 'rejected')),
  add column attested_by uuid references public.profiles(id),
  add column attested_at timestamptz;

create table public.http_cache (
  key text primary key,
  status int not null,
  body jsonb,
  fetched_at timestamptz not null default now()
);
alter table public.http_cache enable row level security;
revoke all on public.http_cache from anon, authenticated;   -- service role only

-- Storage: private bucket, objects at <student uid>/<uuid>.<ext>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidence', 'evidence', false, 10485760,
        array['application/pdf', 'image/png', 'image/jpeg', 'application/zip', 'application/x-zip-compressed'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Staff of the owning student's college (dept_coord: own dept) may read an evidence file.
create function public.can_read_evidence_file(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.students s
    where s.id::text = (storage.foldername(p_name))[1]
      and public.is_staff(s.college_id, s.id))
$$;

create policy evidence_student_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy evidence_student_select on storage.objects for select to authenticated
  using (bucket_id = 'evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy evidence_staff_select on storage.objects for select to authenticated
  using (bucket_id = 'evidence' and public.can_read_evidence_file(name));
