-- Stage 2: private notebook entries.
-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.

create table if not exists public.notebook_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null default '' check (char_length(title) <= 200),
  body        text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists notebook_entries_user_updated_idx
  on public.notebook_entries (user_id, updated_at desc);

-- Keep updated_at current on every edit.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists notebook_entries_set_updated_at on public.notebook_entries;
create trigger notebook_entries_set_updated_at
  before update on public.notebook_entries
  for each row execute function public.set_updated_at();

-- Row Level Security: the database itself only lets you touch your own entries.
alter table public.notebook_entries enable row level security;

drop policy if exists "Owners can read their entries" on public.notebook_entries;
create policy "Owners can read their entries"
  on public.notebook_entries for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Owners can create entries" on public.notebook_entries;
create policy "Owners can create entries"
  on public.notebook_entries for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can update their entries" on public.notebook_entries;
create policy "Owners can update their entries"
  on public.notebook_entries for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can delete their entries" on public.notebook_entries;
create policy "Owners can delete their entries"
  on public.notebook_entries for delete
  to authenticated
  using ((select auth.uid()) = user_id);
