-- Extensions & enums.
-- Supabase installs extensions into the "extensions" schema; functions below call extensions.digest().
create extension if not exists pgcrypto with schema extensions;

create type public.user_role as enum ('univ_admin','college_admin','dept_coord','officer','student','recruiter');
create type public.skill_state as enum ('claimed','verified','expired');
create type public.skill_category as enum ('frontend','backend','dsa','cloud_devops','data_ml','core_cs','soft');
create type public.source_type as enum ('github','leetcode','codeforces','credly','coursera','linkedin','resume','manual');
create type public.evidence_type as enum ('repo','commit','leetcode','codeforces','badge','cert','mock','quiz','mentor','upload','linkedin','resume');
create type public.app_stage as enum ('applied','shortlisted','test','interview','offer','rejected','withdrawn');
create type public.approval_status as enum ('pending','approved','rejected','overridden');
create type public.outcome_type as enum ('placed','higher_studies','entrepreneur','unplaced','competitive_exam');
