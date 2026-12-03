create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now()
);
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  reward_points integer not null default 0 check (reward_points >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.task_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique(user_id, task_id)
);
create index if not exists task_submissions_user_idx on public.task_submissions(user_id, created_at desc);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, display_name)
  values(new.id, coalesce(new.raw_user_meta_data->>'display_name',''))
  on conflict(id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.task_submissions enable row level security;
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile" on public.profiles for select to authenticated using(id = auth.uid());
drop policy if exists "Users read active tasks" on public.tasks;
create policy "Users read active tasks" on public.tasks for select to authenticated using(is_active = true);
drop policy if exists "Users read own submissions" on public.task_submissions;
create policy "Users read own submissions" on public.task_submissions for select to authenticated using(user_id = auth.uid());

insert into public.tasks(title, description, reward_points)
select 'Daily check-in', 'Open the app and view today activity.', 10
where not exists(select 1 from public.tasks where title = 'Daily check-in');

-- Promote your own registered account only after verifying its UUID:
-- update public.profiles set role='admin' where id='YOUR_AUTH_USER_UUID';
