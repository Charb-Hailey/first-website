-- Let logged-in users use the notebook_entries table through the website.
-- Row Level Security (from 0001) still limits each person to their own entries.
-- Logged-out visitors ("anon") get no access at all.
grant select, insert, update, delete on table public.notebook_entries to authenticated;
