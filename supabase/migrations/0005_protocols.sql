-- Protocols library: private file storage + protocol records + links to notebook entries.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run. Nothing here deletes existing data.

-- 1) A private storage bucket for protocol files (max 50 MB per file).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'protocols',
  'protocols',
  false,
  52428800,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'text/markdown',
    'text/csv',
    'image/png',
    'image/jpeg',
    'image/gif',
    'image/webp'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Files live under "<your user id>/..." and only you can read, add, or delete them.
drop policy if exists "Users can read their protocol files" on storage.objects;
create policy "Users can read their protocol files"
  on storage.objects for select to authenticated
  using (bucket_id = 'protocols' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users can upload their protocol files" on storage.objects;
create policy "Users can upload their protocol files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'protocols' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users can delete their protocol files" on storage.objects;
create policy "Users can delete their protocol files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'protocols' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 2) Protocol records.
create table if not exists public.protocols (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 200),
  description  text not null default '',
  tags         text[] not null default '{}',
  file_path    text not null unique,
  file_name    text not null,
  file_size    bigint not null default 0,
  mime_type    text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- the file must be inside the owner's own folder
  constraint protocols_file_in_own_folder check (split_part(file_path, '/', 1) = user_id::text)
);

create index if not exists protocols_user_updated_idx on public.protocols (user_id, updated_at desc);

drop trigger if exists protocols_set_updated_at on public.protocols;
create trigger protocols_set_updated_at
  before update on public.protocols
  for each row execute function public.set_updated_at();

alter table public.protocols enable row level security;

drop policy if exists "Owners can read their protocols" on public.protocols;
create policy "Owners can read their protocols"
  on public.protocols for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Owners can create protocols" on public.protocols;
create policy "Owners can create protocols"
  on public.protocols for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can update their protocols" on public.protocols;
create policy "Owners can update their protocols"
  on public.protocols for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners can delete their protocols" on public.protocols;
create policy "Owners can delete their protocols"
  on public.protocols for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.protocols to authenticated;

-- 3) Links between notebook entries and the protocols they followed.
create table if not exists public.entry_protocols (
  entry_id     uuid not null references public.notebook_entries (id) on delete cascade,
  protocol_id  uuid not null references public.protocols (id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (entry_id, protocol_id)
);

create index if not exists entry_protocols_protocol_idx on public.entry_protocols (protocol_id);

alter table public.entry_protocols enable row level security;

drop policy if exists "Owners can read their links" on public.entry_protocols;
create policy "Owners can read their links"
  on public.entry_protocols for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Owners can link their own entries and protocols" on public.entry_protocols;
create policy "Owners can link their own entries and protocols"
  on public.entry_protocols for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.notebook_entries e where e.id = entry_id and e.user_id = (select auth.uid()))
    and exists (select 1 from public.protocols p where p.id = protocol_id and p.user_id = (select auth.uid()))
  );

drop policy if exists "Owners can unlink" on public.entry_protocols;
create policy "Owners can unlink"
  on public.entry_protocols for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, delete on table public.entry_protocols to authenticated;
