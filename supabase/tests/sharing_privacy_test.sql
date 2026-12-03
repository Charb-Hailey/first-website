-- PRIVACY TEST for friends & sharing. Safe to run any time.
-- Creates 3 temporary fake users (Alice, Bob, Carol), checks who can see/edit what,
-- then deliberately ends with an error so the database UNDOES EVERYTHING it did.
-- The "error" message IS the test report. Look for: ALL n CHECKS PASSED.

do $$
declare
  alice uuid := gen_random_uuid();
  bob   uuid := gen_random_uuid();
  carol uuid := gen_random_uuid();
  private_entry uuid;
  shared_entry uuid;
  shared_idea uuid;
  private_idea uuid;
  alice_comment uuid;
  n int;
  ok boolean;
  report text := '';
  passed int := 0;
  failed int := 0;
begin
  -- set_config(..., true) only lasts for this test. 'role' + 'request.jwt.claims' = "act as this user".

  -- ---------- setup (as database admin) ----------
  insert into auth.users (id, email, aud, role)
  values (alice, alice || '@test.invalid', 'authenticated', 'authenticated'),
         (bob,   bob   || '@test.invalid', 'authenticated', 'authenticated'),
         (carol, carol || '@test.invalid', 'authenticated', 'authenticated');

  -- ---------- Alice creates things ----------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);

  insert into public.profiles (id, username) values (alice, 'test_alice_' || substr(md5(alice::text), 1, 6));
  insert into public.notebook_entries (title, visibility) values ('Alice private', 'private') returning id into private_entry;
  insert into public.notebook_entries (title, visibility) values ('Alice shared', 'friends') returning id into shared_entry;
  insert into public.entry_datasets (entry_id) values (private_entry), (shared_entry);
  insert into public.entry_plates (entry_id) values (private_entry), (shared_entry);
  insert into public.ideas (title, visibility) values ('Alice shared idea', 'friends') returning id into shared_idea;
  insert into public.ideas (title, visibility) values ('Alice private idea', 'private') returning id into private_idea;
  insert into public.idea_comments (idea_id, body) values (shared_idea, 'Alice comment') returning id into alice_comment;
  insert into public.protocols (title, file_path, file_name) values ('Alice protocol', alice || '/test/x.pdf', 'x.pdf');
  insert into public.events (title, starts_at, entry_id) values ('Alice event', now(), shared_entry);
  insert into public.calendar_feeds (token) values (md5(random()::text) || md5(random()::text));

  -- ---------- Bob, NOT yet a friend ----------
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);

  select count(*) into n from public.notebook_entries where user_id = alice;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  non-friend sees none of Alice''s entries';
  else failed := failed + 1; report := report || E'\nFAIL  non-friend saw ' || n || ' of Alice''s entries'; end if;

  select count(*) into n from public.ideas where user_id = alice;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  non-friend sees none of Alice''s ideas';
  else failed := failed + 1; report := report || E'\nFAIL  non-friend saw ' || n || ' of Alice''s ideas'; end if;

  -- Bob sends Alice a request; Bob cannot accept his own request
  insert into public.friendships (addressee) values (alice);
  update public.friendships set status = 'accepted' where requester = bob and addressee = alice;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  requester cannot accept their own request';
  else failed := failed + 1; report := report || E'\nFAIL  requester accepted their own request'; end if;

  select count(*) into n from public.notebook_entries where user_id = alice;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  pending request shows nothing';
  else failed := failed + 1; report := report || E'\nFAIL  pending request exposed ' || n || ' entries'; end if;

  -- ---------- Alice accepts ----------
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  update public.friendships set status = 'accepted' where requester = bob and addressee = alice;

  -- ---------- Bob, now a friend ----------
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);

  select count(*) into n from public.notebook_entries where user_id = alice;
  if n = 1 then passed := passed + 1; report := report || E'\nPASS  friend sees exactly 1 entry (the shared one)';
  else failed := failed + 1; report := report || E'\nFAIL  friend saw ' || n || ' entries (expected 1)'; end if;

  select count(*) into n from public.notebook_entries where id = private_entry;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  friend cannot see the private entry';
  else failed := failed + 1; report := report || E'\nFAIL  friend saw the private entry'; end if;

  select count(*) into n from public.entry_datasets where entry_id in (private_entry, shared_entry);
  if n = 1 then passed := passed + 1; report := report || E'\nPASS  friend sees data only on the shared entry';
  else failed := failed + 1; report := report || E'\nFAIL  friend saw ' || n || ' datasets (expected 1)'; end if;

  update public.notebook_entries set title = 'hacked' where id = shared_entry;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  friend cannot edit a shared entry';
  else failed := failed + 1; report := report || E'\nFAIL  friend edited a shared entry'; end if;

  delete from public.notebook_entries where id = shared_entry;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  friend cannot delete a shared entry';
  else failed := failed + 1; report := report || E'\nFAIL  friend deleted a shared entry'; end if;

  select count(*) into n from public.entry_plates where entry_id in (private_entry, shared_entry);
  if n = 1 then passed := passed + 1; report := report || E'\nPASS  friend sees plate maps only on the shared entry';
  else failed := failed + 1; report := report || E'\nFAIL  friend saw ' || n || ' plate maps (expected 1)'; end if;

  update public.entry_plates set name = 'hacked' where entry_id = shared_entry;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  friend cannot edit a shared plate map';
  else failed := failed + 1; report := report || E'\nFAIL  friend edited a shared plate map'; end if;

  ok := false;
  begin
    insert into public.entry_plates (entry_id) values (shared_entry);
  exception when others then ok := true;
  end;
  if ok then passed := passed + 1; report := report || E'\nPASS  friend cannot add a plate map to someone else''s entry';
  else failed := failed + 1; report := report || E'\nFAIL  friend added a plate map to someone else''s entry'; end if;

  update public.entry_datasets set name = 'hacked' where entry_id = shared_entry;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  friend cannot edit shared data';
  else failed := failed + 1; report := report || E'\nFAIL  friend edited shared data'; end if;

  ok := false;
  begin
    insert into public.entry_datasets (entry_id) values (shared_entry);
  exception when others then ok := true;
  end;
  if ok then passed := passed + 1; report := report || E'\nPASS  friend cannot add data to someone else''s entry';
  else failed := failed + 1; report := report || E'\nFAIL  friend added data to someone else''s entry'; end if;

  select count(*) into n from public.ideas where user_id = alice;
  if n = 1 then passed := passed + 1; report := report || E'\nPASS  friend sees exactly 1 idea (the shared one)';
  else failed := failed + 1; report := report || E'\nFAIL  friend saw ' || n || ' ideas (expected 1)'; end if;

  ok := true;
  begin
    insert into public.idea_comments (idea_id, body) values (shared_idea, 'Bob comment');
  exception when others then ok := false;
  end;
  if ok then passed := passed + 1; report := report || E'\nPASS  friend can comment on a shared idea';
  else failed := failed + 1; report := report || E'\nFAIL  friend could not comment on a shared idea'; end if;

  ok := false;
  begin
    insert into public.idea_comments (idea_id, body) values (private_idea, 'sneaky');
  exception when others then ok := true;
  end;
  if ok then passed := passed + 1; report := report || E'\nPASS  friend cannot comment on a private idea';
  else failed := failed + 1; report := report || E'\nFAIL  friend commented on a private idea'; end if;

  delete from public.idea_comments where id = alice_comment;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  friend cannot delete the owner''s comment';
  else failed := failed + 1; report := report || E'\nFAIL  friend deleted the owner''s comment'; end if;

  select count(*) into n from public.protocols where user_id = alice;
  select n + count(*) into n from public.events where user_id = alice;
  select n + count(*) into n from public.calendar_feeds where user_id = alice;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  friend sees no protocols, events, or calendar link';
  else failed := failed + 1; report := report || E'\nFAIL  friend saw private protocols/events/feed'; end if;

  -- ---------- Carol: not a friend of anyone ----------
  perform set_config('request.jwt.claims', json_build_object('sub', carol, 'role', 'authenticated')::text, true);

  select count(*) into n from public.notebook_entries where user_id = alice;
  select n + count(*) into n from public.ideas where user_id = alice;
  select n + count(*) into n from public.idea_comments where idea_id = shared_idea;
  select n + count(*) into n from public.entry_plates where entry_id in (private_entry, shared_entry);
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  stranger sees no entries, ideas, or comments';
  else failed := failed + 1; report := report || E'\nFAIL  stranger saw ' || n || ' items'; end if;

  select count(*) into n from public.friendships where requester = bob or addressee = bob;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  stranger cannot see other people''s friendships';
  else failed := failed + 1; report := report || E'\nFAIL  stranger saw other people''s friendships'; end if;

  -- ---------- Alice unfriends Bob ----------
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  delete from public.friendships where requester = bob and addressee = alice;
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  select count(*) into n from public.notebook_entries where user_id = alice;
  if n = 0 then passed := passed + 1; report := report || E'\nPASS  after unfriending, access is gone';
  else failed := failed + 1; report := report || E'\nFAIL  after unfriending, still saw ' || n || ' entries'; end if;

  -- ---------- report (and undo everything) ----------
  raise exception E'\n\n%\n%\n\n(This message is the test report. Everything the test created has been undone.)',
    case when failed = 0 then 'ALL ' || passed || ' CHECKS PASSED'
         else failed || ' CHECK(S) FAILED, ' || passed || ' passed' end,
    report;
end;
$$;
