-- TASK EARNING BD — Rewarded ads claims table
-- Run this ONCE in Supabase Dashboard > SQL Editor > New query > Run
-- Required for POST /api/ads/reward (watch ad & earn). Safe to re-run.
-- NOTE: run sql/migration_v2_activation.sql first if you have not yet.

create table if not exists public.rewarded_ad_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_bdt numeric(10,2) not null default 1.00,
  reward_points integer not null default 10,
  claimed_at timestamptz not null default now()
);

create index if not exists rewarded_ad_claims_user_claimed_idx
  on public.rewarded_ad_claims (user_id, claimed_at desc);

alter table public.rewarded_ad_claims enable row level security;
