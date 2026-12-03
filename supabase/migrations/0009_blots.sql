-- Western blots: plan (lanes, antibodies), blot images with annotations, and band quantification.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run. Nothing here deletes existing data.

-- 1) The blot record. Everything except the image files lives in "data":
--    { "plan": {...lanes, antibodies...}, "images": [ { "path": "<user>/<blot>/<file>.png", "bands": [...], ... } ] }
create table if not exists public.entry_blots (
  id          uuid primary key default gen_random_uuid(),
  entry_id    uuid not null references public.notebook_entries (id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null default 'Untitled western' check (char_length(name) <= 200),
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists entry_blots_entry_idx on public.entry_blots (entry_id, created_at);

drop trigger if exists entry_blots_set_updated_at on public.entry_blots;
create trigger entry_blots_set_updated_at
  before update on public.entry_blots
  for each row execute function public.set_updated_at();

alter table public.entry_blots enable row level security;

drop policy if exists "Owners can read their blots" on public.entry_blots;
create policy "Owners can read their blots"
  on public.entry_blots for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Owners can add blots to their entries" on public.entry_blots;
create policy "Owners can add blots to their entries"
  on public.entry_blots for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.notebook_entries e
      where e.id = entry_id and e.user_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can update their blots" on public.entry_blots;
create policy "Owners can update their blots"
  on public.entry_blots for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can delete their blots" on public.entry_blots;
create policy "Owners can delete their blots"
  on public.entry_blots for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Friends can read blots on shared entries" on public.entry_blots;
create policy "Friends can read blots on shared entries"
  on public.entry_blots for select to authenticated
  using (
    exists (
      select 1 from public.notebook_entries e
      where e.id = entry_id and e.visibility = 'friends' and public.is_friend(e.user_id)
    )
  );

grant select, insert, update, delete on table public.entry_blots to authenticated;

-- 2) Private storage for blot images (PNG / JPEG / WebP, up to 20 MB each).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('blots', 'blots', false, 20971520, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Owners: only inside their own folder (<user id>/...).
drop policy if exists "Users can read their blot images" on storage.objects;
create policy "Users can read their blot images"
  on storage.objects for select to authenticated
  using (bucket_id = 'blots' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users can upload their blot images" on storage.objects;
create policy "Users can upload their blot images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'blots' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users can delete their blot images" on storage.objects;
create policy "Users can delete their blot images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'blots' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Friends: can view an image only if it belongs to a blot on an entry shared with them.
drop policy if exists "Friends can view images on shared blots" on storage.objects;
create policy "Friends can view images on shared blots"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'blots'
    and exists (
      select 1
      from public.entry_blots b
      join public.notebook_entries e on e.id = b.entry_id
      -- "objects.name" = the image file's path (not the blot's own "name" column)
      where (storage.foldername(objects.name))[1] = b.user_id::text
        and b.data -> 'images' @> jsonb_build_array(jsonb_build_object('path', objects.name))
        and e.visibility = 'friends'
        and public.is_friend(e.user_id)
    )
  );
