-- Plate maps: 6- to 384-well plate layouts (samples, treatments, targets, concentrations) on an entry.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run. Nothing here deletes existing data.

create table if not exists public.entry_plates (
  id          uuid primary key default gen_random_uuid(),
  entry_id    uuid not null references public.notebook_entries (id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null default 'Untitled plate' check (char_length(name) <= 200),
  -- { "format": 96, "purpose": "qpcr", "concUnit": "nM", "wells": { "A1": { "role": "sample", "sample": "WT", ... } } }
  layout      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists entry_plates_entry_idx on public.entry_plates (entry_id, created_at);

drop trigger if exists entry_plates_set_updated_at on public.entry_plates;
create trigger entry_plates_set_updated_at
  before update on public.entry_plates
  for each row execute function public.set_updated_at();

alter table public.entry_plates enable row level security;

drop policy if exists "Owners can read their plates" on public.entry_plates;
create policy "Owners can read their plates"
  on public.entry_plates for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Owners can add plates to their entries" on public.entry_plates;
create policy "Owners can add plates to their entries"
  on public.entry_plates for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.notebook_entries e
      where e.id = entry_id and e.user_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can update their plates" on public.entry_plates;
create policy "Owners can update their plates"
  on public.entry_plates for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can delete their plates" on public.entry_plates;
create policy "Owners can delete their plates"
  on public.entry_plates for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Friends can view (never edit) plates on entries shared with friends.
drop policy if exists "Friends can read plates on shared entries" on public.entry_plates;
create policy "Friends can read plates on shared entries"
  on public.entry_plates for select to authenticated
  using (
    exists (
      select 1 from public.notebook_entries e
      where e.id = entry_id and e.visibility = 'friends' and public.is_friend(e.user_id)
    )
  );

grant select, insert, update, delete on table public.entry_plates to authenticated;
