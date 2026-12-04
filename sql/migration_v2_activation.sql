-- TASK EARNING BD — v2 Activation Migration
-- Run this ONCE in Supabase Dashboard > SQL Editor > New query > Run
-- Safe to run on the existing (v1) database: it only adds what is missing.

create extension if not exists "pgcrypto";

-- ---------- profiles: add v2 columns ----------
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists balance_bdt numeric(12,2) not null default 0.00;
alter table public.profiles add column if not exists points integer not null default 0;
alter table public.profiles add column if not exists completed_tasks integer not null default 0;
alter table public.profiles add column if not exists pending_tasks integer not null default 0;
alter table public.profiles add column if not exists today_earned_bdt numeric(12,2) not null default 0.00;
alter table public.profiles add column if not exists total_withdrawn_bdt numeric(12,2) not null default 0.00;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

-- backfill full_name from v1 display_name where empty
update public.profiles set full_name = display_name where full_name is null and display_name is not null;

-- v1 restricted role to ('user','admin'); v2 uses 'OPERATOR'. Drop the old check.
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.profiles'::regclass and contype = 'c' and conname like '%role%'
  loop
    execute format('alter table public.profiles drop constraint %I', c);
  end loop;
end $$;

-- ---------- tasks: add v2 columns ----------
alter table public.tasks add column if not exists task_type text;
alter table public.tasks add column if not exists reward_bdt numeric(10,2) not null default 0.00;
alter table public.tasks add column if not exists duration_seconds integer not null default 15;
alter table public.tasks add column if not exists cooldown_minutes integer not null default 60;
alter table public.tasks add column if not exists sort_order integer not null default 0;
update public.tasks set task_type = 'DAILY_CHECKIN' where task_type is null;

-- ---------- new v2 tables ----------
create table if not exists public.task_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  status text not null check (status in ('PENDING','COMPLETED','REJECTED')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  reward_bdt_awarded numeric(10,2) default 0,
  reward_points_awarded integer default 0
);

create table if not exists public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  method text not null check (method in ('bKash','Nagad')),
  wallet_number text not null,
  amount_bdt numeric(12,2) not null check (amount_bdt >= 50),
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED')),
  ip_address text,
  created_at timestamptz not null default now()
);

create table if not exists public.login_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  device_model text,
  device_brand text,
  manufacturer text,
  android_version text,
  app_version text,
  network_type text,
  ip_address text,
  created_at timestamptz not null default now()
);

alter table public.task_completions enable row level security;
alter table public.withdrawals enable row level security;
alter table public.login_sessions enable row level security;

-- ---------- seed v2 tasks (only if missing) ----------
insert into public.tasks (title, description, task_type, reward_bdt, reward_points, duration_seconds, cooldown_minutes, sort_order)
select 'Cyber Sponsor Video Ad #1','Watch the full verified sponsor stream and wait for server-side timer validation.','VIDEO_AD',5.00,50,15,30,1
where not exists (select 1 from public.tasks where title = 'Cyber Sponsor Video Ad #1');

insert into public.tasks (title, description, task_type, reward_bdt, reward_points, duration_seconds, cooldown_minutes, sort_order)
select 'Daily Operator Check-In','Verify your active session node on the Task Earning BD network.','DAILY_CHECKIN',3.50,35,8,1440,2
where not exists (select 1 from public.tasks where title = 'Daily Operator Check-In');

insert into public.tasks (title, description, task_type, reward_bdt, reward_points, duration_seconds, cooldown_minutes, sort_order)
select 'Partner App Showcase Ad','Preview our featured partner utility campaign and verify completion.','APP_MISSION',8.00,80,20,120,3
where not exists (select 1 from public.tasks where title = 'Partner App Showcase Ad');

insert into public.tasks (title, description, task_type, reward_bdt, reward_points, duration_seconds, cooldown_minutes, sort_order)
select 'Cyber Team Help Pulse Survey','Complete network quality telemetry verification pulse.','CYBER_SURVEY',6.00,60,12,180,4
where not exists (select 1 from public.tasks where title = 'Cyber Team Help Pulse Survey');

insert into public.tasks (title, description, task_type, reward_bdt, reward_points, duration_seconds, cooldown_minutes, sort_order)
select 'High-Yield Rewarded Ad Stream','Stream high-priority rewarded ad slot with real-time verification.','VIDEO_AD',10.00,100,25,60,5
where not exists (select 1 from public.tasks where title = 'High-Yield Rewarded Ad Stream');
