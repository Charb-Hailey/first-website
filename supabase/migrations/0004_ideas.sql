-- Ideas board: future experiment ideas, with comments.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run. Nothing here deletes existing data.

create table if not exists public.ideas (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  details     text not null default '',
  status      text not null default 'someday' check (status in ('someday', 'planned', 'tried')),
  tags        text[] not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists ideas_user_updated_idx on public.ideas (user_id, updated_at desc);

drop trigger if exists ideas_set_updated_at on public.ideas;
create trigger ideas_set_updated_at
  before update on public.ideas
  for each row execute function public.set_updated_at();

create table if not exists public.idea_comments (
  id          uuid primary key default gen_random_uuid(),
  idea_id     uuid not null references public.ideas (id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 5000),
  created_at  timestamptz not null default now()
);

create index if not exists idea_comments_idea_idx on public.idea_comments (idea_id, created_at);

-- Privacy: for now, ideas and their comments are visible only to the idea's owner.
-- (When friends are added, we'll add a rule letting friends read and comment on shared ideas.)
alter table public.ideas enable row level security;
alter table public.idea_comments enable row level security;

drop policy if exists "Owners can read their ideas" on public.ideas;
create policy "Owners can read their ideas"
  on public.ideas for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Owners can create ideas" on public.ideas;
create policy "Owners can create ideas"
  on public.ideas for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can update their ideas" on public.ideas;
create policy "Owners can update their ideas"
  on public.ideas for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can delete their ideas" on public.ideas;
create policy "Owners can delete their ideas"
  on public.ideas for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Idea owners can read comments" on public.idea_comments;
create policy "Idea owners can read comments"
  on public.idea_comments for select to authenticated
  using (
    exists (
      select 1 from public.ideas i
      where i.id = idea_id and i.user_id = (select auth.uid())
    )
  );

drop policy if exists "Idea owners can comment" on public.idea_comments;
create policy "Idea owners can comment"
  on public.idea_comments for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.ideas i
      where i.id = idea_id and i.user_id = (select auth.uid())
    )
  );

drop policy if exists "Authors can delete their comments" on public.idea_comments;
create policy "Authors can delete their comments"
  on public.idea_comments for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.ideas to authenticated;
grant select, insert, delete on table public.idea_comments to authenticated;
