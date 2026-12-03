-- Friends and sharing.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run. Nothing here deletes data, and everything you've already written stays PRIVATE.

-- 1) Profiles: a public username + display name (no email) so friends can find each other.
create table if not exists public.profiles (
  id            uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  username      text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name  text not null default '' check (char_length(display_name) <= 60),
  created_at    timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Signed-in users can see profiles" on public.profiles;
create policy "Signed-in users can see profiles"
  on public.profiles for select to authenticated
  using (true);

drop policy if exists "Users can create their profile" on public.profiles;
create policy "Users can create their profile"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "Users can edit their profile" on public.profiles;
create policy "Users can edit their profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

grant select, insert on table public.profiles to authenticated;
grant update (username, display_name) on table public.profiles to authenticated;

-- 2) Friendships: a request from one person to another, which the other person accepts.
create table if not exists public.friendships (
  requester   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  addressee   uuid not null references auth.users (id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at  timestamptz not null default now(),
  primary key (requester, addressee),
  constraint friendships_not_self check (requester <> addressee)
);

-- Only one friendship per pair, whichever direction it was requested in.
create unique index if not exists friendships_pair_idx
  on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index if not exists friendships_addressee_idx on public.friendships (addressee);

alter table public.friendships enable row level security;

drop policy if exists "People can see their own friendships" on public.friendships;
create policy "People can see their own friendships"
  on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester, addressee));

drop policy if exists "People can send friend requests" on public.friendships;
create policy "People can send friend requests"
  on public.friendships for insert to authenticated
  with check ((select auth.uid()) = requester and status = 'pending');

drop policy if exists "People can accept requests sent to them" on public.friendships;
create policy "People can accept requests sent to them"
  on public.friendships for update to authenticated
  using ((select auth.uid()) = addressee and status = 'pending')
  with check ((select auth.uid()) = addressee and status = 'accepted');

drop policy if exists "Either person can remove a friendship" on public.friendships;
create policy "Either person can remove a friendship"
  on public.friendships for delete to authenticated
  using ((select auth.uid()) in (requester, addressee));

grant select, insert, delete on table public.friendships to authenticated;
grant update (status) on table public.friendships to authenticated;

-- Is `other` an accepted friend of the person asking?
create or replace function public.is_friend(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and (
        (f.requester = (select auth.uid()) and f.addressee = other)
        or (f.addressee = (select auth.uid()) and f.requester = other)
      )
  );
$$;

revoke all on function public.is_friend(uuid) from public;
grant execute on function public.is_friend(uuid) to authenticated;

-- 3) Sharing setting on notebook entries and ideas. Default: private.
alter table public.notebook_entries
  add column if not exists visibility text not null default 'private'
  check (visibility in ('private', 'friends'));

alter table public.ideas
  add column if not exists visibility text not null default 'private'
  check (visibility in ('private', 'friends'));

-- 4) Friends can READ (never edit) what you share.
drop policy if exists "Friends can read shared entries" on public.notebook_entries;
create policy "Friends can read shared entries"
  on public.notebook_entries for select to authenticated
  using (visibility = 'friends' and public.is_friend(user_id));

drop policy if exists "Friends can read data on shared entries" on public.entry_datasets;
create policy "Friends can read data on shared entries"
  on public.entry_datasets for select to authenticated
  using (
    exists (
      select 1 from public.notebook_entries e
      where e.id = entry_id and e.visibility = 'friends' and public.is_friend(e.user_id)
    )
  );

drop policy if exists "Friends can read shared ideas" on public.ideas;
create policy "Friends can read shared ideas"
  on public.ideas for select to authenticated
  using (visibility = 'friends' and public.is_friend(user_id));

-- 5) Comments on ideas: the owner and (for shared ideas) friends can read and comment.
drop policy if exists "Idea owners can read comments" on public.idea_comments;
drop policy if exists "Idea owners and friends can read comments" on public.idea_comments;
create policy "Idea owners and friends can read comments"
  on public.idea_comments for select to authenticated
  using (
    exists (
      select 1 from public.ideas i
      where i.id = idea_id
        and (i.user_id = (select auth.uid()) or (i.visibility = 'friends' and public.is_friend(i.user_id)))
    )
  );

drop policy if exists "Idea owners can comment" on public.idea_comments;
drop policy if exists "Idea owners and friends can comment" on public.idea_comments;
create policy "Idea owners and friends can comment"
  on public.idea_comments for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.ideas i
      where i.id = idea_id
        and (i.user_id = (select auth.uid()) or (i.visibility = 'friends' and public.is_friend(i.user_id)))
    )
  );

-- Authors can delete their own comments; idea owners can delete any comment on their idea.
drop policy if exists "Authors can delete their comments" on public.idea_comments;
drop policy if exists "Authors and idea owners can delete comments" on public.idea_comments;
create policy "Authors and idea owners can delete comments"
  on public.idea_comments for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (select 1 from public.ideas i where i.id = idea_id and i.user_id = (select auth.uid()))
  );
