-- Stage 3: Methods / Results sections on entries, plus data tables with editable graphs.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run. Nothing here deletes existing entries.

-- 1) Methods and Results sections. The existing "body" column becomes "General notes".
alter table public.notebook_entries
  add column if not exists methods text not null default '',
  add column if not exists results text not null default '';

-- 2) Datasets: a data table + saved graph settings, attached to an entry.
create table if not exists public.entry_datasets (
  id          uuid primary key default gen_random_uuid(),
  entry_id    uuid not null references public.notebook_entries (id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null default 'Untitled dataset' check (char_length(name) <= 200),
  -- { "columns": [ { "name": "Control", "values": [1.2, 1.4, null] }, ... ] }
  data        jsonb not null default '{"columns": []}'::jsonb,
  -- { "type": "bar", "title": "", "xLabel": "", "yLabel": "", "errorBar": "sd", ... }
  chart       jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists entry_datasets_entry_idx
  on public.entry_datasets (entry_id, created_at);

drop trigger if exists entry_datasets_set_updated_at on public.entry_datasets;
create trigger entry_datasets_set_updated_at
  before update on public.entry_datasets
  for each row execute function public.set_updated_at();

-- 3) Privacy: only the owner can see or change a dataset, and only on their own entries.
alter table public.entry_datasets enable row level security;

drop policy if exists "Owners can read their datasets" on public.entry_datasets;
create policy "Owners can read their datasets"
  on public.entry_datasets for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Owners can add datasets to their entries" on public.entry_datasets;
create policy "Owners can add datasets to their entries"
  on public.entry_datasets for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.notebook_entries e
      where e.id = entry_id and e.user_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can update their datasets" on public.entry_datasets;
create policy "Owners can update their datasets"
  on public.entry_datasets for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can delete their datasets" on public.entry_datasets;
create policy "Owners can delete their datasets"
  on public.entry_datasets for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 4) Table access for logged-in users (RLS above still limits them to their own rows).
grant select, insert, update, delete on table public.entry_datasets to authenticated;
