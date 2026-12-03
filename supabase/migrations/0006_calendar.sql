-- Calendar: events (experiments, deadlines, meetings, reminders) + a private subscribe feed.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run. Nothing here deletes existing data.

create table if not exists public.events (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 200),
  description  text not null default '',
  kind         text not null default 'experiment'
                 check (kind in ('experiment', 'deadline', 'meeting', 'reminder')),
  starts_at    timestamptz not null,
  ends_at      timestamptz,
  all_day      boolean not null default false,
  entry_id     uuid references public.notebook_entries (id) on delete set null,
  protocol_id  uuid references public.protocols (id) on delete set null,
  idea_id      uuid references public.ideas (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint events_end_after_start check (ends_at is null or ends_at >= starts_at)
);

create index if not exists events_user_start_idx on public.events (user_id, starts_at);
create index if not exists events_entry_idx on public.events (entry_id) where entry_id is not null;

drop trigger if exists events_set_updated_at on public.events;
create trigger events_set_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

alter table public.events enable row level security;

drop policy if exists "Owners can read their events" on public.events;
create policy "Owners can read their events"
  on public.events for select to authenticated
  using ((select auth.uid()) = user_id);

-- Events may only link to your own entries, protocols, and ideas.
drop policy if exists "Owners can create events" on public.events;
create policy "Owners can create events"
  on public.events for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (entry_id is null or exists (select 1 from public.notebook_entries e where e.id = entry_id and e.user_id = (select auth.uid())))
    and (protocol_id is null or exists (select 1 from public.protocols p where p.id = protocol_id and p.user_id = (select auth.uid())))
    and (idea_id is null or exists (select 1 from public.ideas i where i.id = idea_id and i.user_id = (select auth.uid())))
  );

drop policy if exists "Owners can update their events" on public.events;
create policy "Owners can update their events"
  on public.events for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (entry_id is null or exists (select 1 from public.notebook_entries e where e.id = entry_id and e.user_id = (select auth.uid())))
    and (protocol_id is null or exists (select 1 from public.protocols p where p.id = protocol_id and p.user_id = (select auth.uid())))
    and (idea_id is null or exists (select 1 from public.ideas i where i.id = idea_id and i.user_id = (select auth.uid())))
  );

drop policy if exists "Owners can delete their events" on public.events;
create policy "Owners can delete their events"
  on public.events for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.events to authenticated;

-- Private subscribe link: one secret token per person.
create table if not exists public.calendar_feeds (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  token       text not null unique check (char_length(token) >= 32),
  created_at  timestamptz not null default now()
);

alter table public.calendar_feeds enable row level security;

drop policy if exists "Owners can read their feed" on public.calendar_feeds;
create policy "Owners can read their feed"
  on public.calendar_feeds for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Owners can create their feed" on public.calendar_feeds;
create policy "Owners can create their feed"
  on public.calendar_feeds for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can reset their feed" on public.calendar_feeds;
create policy "Owners can reset their feed"
  on public.calendar_feeds for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can turn off their feed" on public.calendar_feeds;
create policy "Owners can turn off their feed"
  on public.calendar_feeds for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.calendar_feeds to authenticated;

-- Google Calendar fetches the feed without logging in, so this function looks up events by the
-- secret token only. It returns calendar fields only — never notebook contents or files.
create or replace function public.calendar_feed_events(feed_token text)
returns table (
  id uuid,
  title text,
  description text,
  kind text,
  starts_at timestamptz,
  ends_at timestamptz,
  all_day boolean,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.title, e.description, e.kind, e.starts_at, e.ends_at, e.all_day, e.updated_at
  from public.events e
  join public.calendar_feeds f on f.user_id = e.user_id
  where char_length(feed_token) >= 32
    and f.token = feed_token
    and e.starts_at > now() - interval '180 days'
  order by e.starts_at
  limit 2000;
$$;

revoke all on function public.calendar_feed_events(text) from public;
grant execute on function public.calendar_feed_events(text) to anon, authenticated;
