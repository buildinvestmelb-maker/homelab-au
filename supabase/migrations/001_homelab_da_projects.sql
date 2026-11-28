-- HomeLab. DA — Commercial Cloud Home Designs & Custom Estate Guidelines Schema
-- Strict Row-Level Security (Private Data Wall): auth.uid() = user_id
-- Run once in your Supabase SQL Editor when enabling multi-device cloud sync.

create table if not exists public.homelab_projects (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  idempotency_key text,
  name text not null check (char_length(trim(name)) between 1 and 180),
  state text not null check (state in ('NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT')),
  estate_id text not null default 'custom',
  estate_name text not null default '',
  lot_area_sqm numeric not null check (lot_area_sqm >= 80 and lot_area_sqm <= 50000),
  gfa_sqm numeric not null default 0 check (gfa_sqm >= 0),
  gate1_passed boolean not null default false,
  gate2_passed boolean not null default false,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists homelab_projects_user_idempotency_idx
  on public.homelab_projects (user_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists homelab_projects_user_updated_idx
  on public.homelab_projects (user_id, updated_at desc);

alter table public.homelab_projects enable row level security;

drop policy if exists "homelab_projects_select_own" on public.homelab_projects;
create policy "homelab_projects_select_own"
  on public.homelab_projects
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "homelab_projects_insert_own" on public.homelab_projects;
create policy "homelab_projects_insert_own"
  on public.homelab_projects
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "homelab_projects_update_own" on public.homelab_projects;
create policy "homelab_projects_update_own"
  on public.homelab_projects
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "homelab_projects_delete_own" on public.homelab_projects;
create policy "homelab_projects_delete_own"
  on public.homelab_projects
  for delete
  to authenticated
  using (auth.uid() = user_id);
