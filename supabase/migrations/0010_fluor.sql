-- Fluorescence channel merges: channel images, display settings and a merged preview.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run. Nothing here deletes existing data.

-- 1) The merge record. Everything except the image files lives in "data":
--    { "channels": [ { "path": "<user>/<merge>/<file>.tif", "fluor": "gfp", "min": 120, "max": 3900, ... } ],
--      "umPerPx": 0.1625, "colorblindSafe": false, "profile": {...}, "composite": "<user>/<merge>/composite.png" }
create table if not exists public.entry_fluor (
  id          uuid primary key default gen_random_uuid(),
  entry_id    uuid not null references public.notebook_entries (id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null default 'Untitled merge' check (char_length(name) <= 200),
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists entry_fluor_entry_idx on public.entry_fluor (entry_id, created_at);
create index if not exists entry_fluor_user_idx on public.entry_fluor (user_id, updated_at desc);

drop trigger if exists entry_fluor_set_updated_at on public.entry_fluor;
create trigger entry_fluor_set_updated_at
  before update on public.entry_fluor
  for each row execute function public.set_updated_at();

alter table public.entry_fluor enable row level security;

drop policy if exists "Owners can read their merges" on public.entry_fluor;
create policy "Owners can read their merges"
  on public.entry_fluor for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Owners can add merges to their entries" on public.entry_fluor;
create policy "Owners can add merges to their entries"
  on public.entry_fluor for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.notebook_entries e
      where e.id = entry_id and e.user_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can update their merges" on public.entry_fluor;
create policy "Owners can update their merges"
  on public.entry_fluor for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can delete their merges" on public.entry_fluor;
create policy "Owners can delete their merges"
  on public.entry_fluor for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Friends can read merges on shared entries" on public.entry_fluor;
create policy "Friends can read merges on shared entries"
  on public.entry_fluor for select to authenticated
  using (
    exists (
      select 1 from public.notebook_entries e
      where e.id = entry_id and e.visibility = 'friends' and public.is_friend(e.user_id)
    )
  );

grant select, insert, update, delete on table public.entry_fluor to authenticated;

-- 2) Private storage for channel images and merged previews (TIFF / PNG / JPEG / WebP, up to 60 MB each).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fluor', 'fluor', false, 62914560, array['image/tiff', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Owners: only inside their own folder (<user id>/...).
drop policy if exists "Users can read their fluorescence images" on storage.objects;
create policy "Users can read their fluorescence images"
  on storage.objects for select to authenticated
  using (bucket_id = 'fluor' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users can upload their fluorescence images" on storage.objects;
create policy "Users can upload their fluorescence images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'fluor' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- The merged preview is replaced on every save (upsert), which needs update rights too.
drop policy if exists "Users can replace their fluorescence images" on storage.objects;
create policy "Users can replace their fluorescence images"
  on storage.objects for update to authenticated
  using (bucket_id = 'fluor' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'fluor' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users can delete their fluorescence images" on storage.objects;
create policy "Users can delete their fluorescence images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'fluor' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Friends: can view a file only if it belongs to a merge on an entry shared with them.
drop policy if exists "Friends can view images on shared merges" on storage.objects;
create policy "Friends can view images on shared merges"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'fluor'
    and exists (
      select 1
      from public.entry_fluor f
      join public.notebook_entries e on e.id = f.entry_id
      -- "objects.name" = the file's path (not the merge's own "name" column)
      where (storage.foldername(objects.name))[1] = f.user_id::text
        and (
          f.data -> 'channels' @> jsonb_build_array(jsonb_build_object('path', objects.name))
          or f.data ->> 'composite' = objects.name
        )
        and e.visibility = 'friends'
        and public.is_friend(e.user_id)
    )
  );
