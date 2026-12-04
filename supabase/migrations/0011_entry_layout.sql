-- Entry layout: the order and width of every block on an entry page (text sections, text boxes,
-- data tables, plate maps, westerns, fluorescence merges...), plus the text of free text boxes.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run. Nothing here deletes existing data.
--
-- Shape: [ { "key": "methods", "width": "full" },
--          { "key": "dataset:<id>", "width": "twoThirds" },
--          { "key": "note:<random id>", "width": "third", "text": "Outlier in lane 3 — re-run" } ]
-- An empty list means "default order". The existing row-level security on notebook_entries covers
-- this column: only the owner can change it, and friends can read it on entries shared with them.

alter table public.notebook_entries
  add column if not exists layout jsonb not null default '[]'::jsonb;

alter table public.notebook_entries
  drop constraint if exists notebook_entries_layout_is_array;
alter table public.notebook_entries
  add constraint notebook_entries_layout_is_array
  check (jsonb_typeof(layout) = 'array' and pg_column_size(layout) < 500000);

-- Table-level grants already include every column, but repeat them so this file works on its own.
grant select, insert, update, delete on table public.notebook_entries to authenticated;
