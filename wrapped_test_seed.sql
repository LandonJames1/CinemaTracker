-- ============================================================================
-- Wrapped test account: CLEARS a test account's data, then fills it with made-up
-- 2026 watches and ratings, so Wrapped can be tested without looking at anyone's
-- real data. Run it again any time to get a fresh, different year.
--
-- How to use:
--   1. Make a test account (Supabase dashboard → Authentication → Add user, or sign up in the app).
--   2. Put that email in test_email below, set movie_count (how many movies it rated),
--      and run this in the Supabase SQL editor.
--   3. In the app's Settings page admin panel, set Wrapped to "Testers" and Save.
--   4. Log in as the test account: the Wrapped banner is at the top of Home.
--
-- What it does (only to that one account):
--   Clears: its ratings + watch logs (and any reactions on them), its Bucket List
--   contents, drafts, earned achievements, taste profile and cached Home picks.
--   Then fills:
--   - marks it as a Wrapped tester (Users.wrapped_tester = true)
--   - movie_count random catalog movies "watched" on random 2026 dates (about 1 in 10 in a
--     theater, a few rewatches), each with a made-up rating and a short review
--   - 12 other random movies on its Bucket List
--   Ratings lean on plot and pacing, so the "moves your score most" page has a shape.
--
-- Safety: this DELETES data, so it refuses the owner's account and any account that
-- someone follows (a sign it's a real person). It only ever touches the one account
-- whose email you put below.
-- ============================================================================
do $$
declare
  test_email text := 'REPLACE_WITH_TEST_ACCOUNT_EMAIL';
  movie_count int := 140;   -- how many movies it rated: 15 = the fewest Wrapped shows (under 15 shows the "rate N more" card)
  uid uuid;
  bucket_id uuid;
  m record;
  d date;
  base numeric;
  s_act int; s_plot int; s_img int; s_snd int; s_dial int; s_pace int;
  o int;
  cleared int;
  reviews text[] := array[
    'Incredible ending. The score gave me chills.',
    'Funny and charming, with real chemistry between the leads.',
    'Too slow in the middle, but the last act is great.',
    'Beautiful to look at, but the story never clicked for me.',
    'Tense the whole way through. Could not look away.',
    'Predictable and a little boring. Forgettable.',
    'Sharp dialogue and a perfect cast.',
    'A cozy rewatch. Still holds up.',
    'Overlong and messy, but the action is fun.',
    'Heartbreaking and beautiful. Made me cry.',
    'Weird in the best way. Totally original.',
    'The twist was obvious, but I still had fun.'
  ];
begin
  select id into uid from auth.users where lower(email) = lower(trim(test_email));
  if uid is null then
    raise exception 'No account with the email "%". Make the test account first, then put its email in test_email.', test_email;
  end if;
  -- the owner's account (also the guest-mode demo account) is never touched
  if lower(trim(test_email)) = 'landon.talus@gmail.com' or uid = '02e69be6-32eb-447e-9a0c-9469dc5ea41e'::uuid then
    raise exception 'That is the owner account. Use a separate test account.';
  end if;
  if exists (select 1 from public."Follows" f where f.followed_id = uid) then
    raise exception 'Someone follows this account, so it looks like a real person''s account. This script only wipes test accounts.';
  end if;

  -- 1) clear the test account ------------------------------------------------
  select count(*) into cleared from public."Movie Ratings" r where r.user_id = uid;
  delete from public."Watch Logs" w where w.user_id = uid;       -- before ratings (a watch log needs its rating)
  delete from public."Movie Ratings" r where r.user_id = uid;    -- reactions on these go with them
  delete from public."Movie Lists" ml
   using public."Lists" l
   where ml.list_id = l.id and l.user_id = uid and lower(l.list_name) = 'bucket list';
  -- the rest is best-effort: skipped quietly if a table doesn't exist
  begin delete from public."Review Drafts" x where x.user_id = uid; exception when undefined_table then null; end;
  begin delete from public."User Achievements" x where x.user_id = uid; exception when undefined_table then null; end;
  begin delete from public."Taste Profiles" x where x.user_id = uid; exception when undefined_table then null; end;
  begin delete from public."Home Recommendations" x where x.user_id = uid; exception when undefined_table then null; end;
  update public."Users" set achievement_points = 0, wrapped_tester = true where id = uid;

  -- 2) fill it again ----------------------------------------------------------------
  for m in
    select mv.id
      from public."Movies" mv
     where mv.poster_path is not null and coalesce(mv.runtime_minutes, 0) > 0
     order by random()
     limit movie_count
  loop
    d := date '2026-01-01' + (random() * 333)::int;
    base := 50 + random() * 45;
    s_act  := greatest(30, least(100, round(base + (random() - 0.5) * 24)))::int;
    s_plot := greatest(30, least(100, round(base + (random() - 0.5) * 24)))::int;
    s_img  := greatest(30, least(100, round(base + (random() - 0.5) * 24)))::int;
    s_snd  := greatest(30, least(100, round(base + (random() - 0.5) * 24)))::int;
    s_dial := greatest(30, least(100, round(base + (random() - 0.5) * 24)))::int;
    s_pace := greatest(30, least(100, round(base + (random() - 0.5) * 24)))::int;
    o := greatest(30, least(100, round(
           0.35 * s_plot + 0.22 * s_pace + 0.15 * s_act + 0.12 * s_dial + 0.09 * s_img + 0.07 * s_snd
           + (random() - 0.5) * 6)))::int;

    insert into public."Movie Ratings" (
      user_id, movie_id, watch_date, tier, overall_rating,
      acting_rating, plot_rating, imagery_rating, sound_rating, dialogue_rating, pacing_rating, notes)
    values (
      uid, m.id, d,
      case when o >= 90 then 'S-Tier' when o >= 80 then 'A-Tier' when o >= 70 then 'B-Tier'
           when o >= 60 then 'C-Tier' when o >= 50 then 'D-Tier' else 'F-Tier' end,
      o, s_act, s_plot, s_img, s_snd, s_dial, s_pace,
      reviews[1 + floor(random() * array_length(reviews, 1))::int]);

    -- watch logs go in AFTER the rating: a database rule (cascades.sql) only allows a
    -- Watch Logs row for a movie the user has rated
    insert into public."Watch Logs" (user_id, movie_id, watch_date, watch_method)
    values (uid, m.id, d, case when random() < 0.1 then 'In Theater' else 'At Home' end);
    if random() < 0.1 then
      insert into public."Watch Logs" (user_id, movie_id, watch_date, watch_method)
      values (uid, m.id, least(date '2026-11-30', d + 15 + (random() * 60)::int), 'At Home');
    end if;
  end loop;

  -- the Bucket List (made at signup; created here if it's somehow missing)
  select l.id into bucket_id from public."Lists" l where l.user_id = uid and lower(l.list_name) = 'bucket list' limit 1;
  if bucket_id is null then
    insert into public."Lists" (user_id, list_name) values (uid, 'Bucket List') returning id into bucket_id;
  end if;
  insert into public."Movie Lists" (list_id, movie_id, user_id, added_by, created_at)
  select bucket_id, mv.id, uid, uid, timestamp '2026-01-05' + random() * interval '300 days'
    from public."Movies" mv
   where mv.poster_path is not null
     and not exists (select 1 from public."Watch Logs" w where w.user_id = uid and w.movie_id = mv.id)
   order by random()
   limit 12
  on conflict do nothing;

  raise notice 'Done: cleared % old ratings, added % new ones. The account is a Wrapped tester.',
    cleared, (select count(*) from public."Movie Ratings" r where r.user_id = uid);
end $$;
