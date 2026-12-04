-- Phase 13: one demand value per (skill, month, source) so imports upsert; workshops know their cohort.
delete from public.market_trends a using public.market_trends b
  where a.skill_id = b.skill_id and a.month = b.month and a.source is not distinct from b.source and a.created_at < b.created_at;
create unique index if not exists market_trends_skill_month_source on public.market_trends (skill_id, month, source);
alter table public.workshops add column if not exists batch int, add column if not exists branch text;
