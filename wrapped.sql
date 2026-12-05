-- ============================================================================
-- Wrapped (the yearly recap): launch controls, testers, and the two functions
-- the app calls. Run once; safe to re-run (idempotent). No swift-api redeploy
-- needed for this file (the "Wrapped is ready" push is a separate edge action).
--
-- What it adds:
--   1. Settings.wrapped_status ('off' | 'testers' | 'live') + wrapped_start /
--      wrapped_end: who can see Wrapped and which dates it covers. Edited from
--      the Settings page admin panel. Starts 'off', so running this changes
--      nothing users can see.
--   2. Users.wrapped_tester: accounts that see Wrapped while the status is
--      'testers'. Only settable from the SQL editor / service role (a trigger
--      stops users from flipping it on themselves).
--   3. get_wrapped_status(): what the Home banner needs (can this user see
--      Wrapped, and how many of the 15 required ratings they have).
--   4. get_wrapped(): one user's raw rows for the period, in one call. The app
--      (assets/js/28-wrapped-data.js) turns them into every number the pages show.
--
-- Which movies count: a movie is in someone's Wrapped if they WATCHED it in the
-- period (a Watch Logs row dated between wrapped_start and wrapped_end). The
-- 10-rating minimum counts their ratings of those movies.
-- ============================================================================

-- 1) Launch controls ---------------------------------------------------------
alter table public."Settings"
  add column if not exists wrapped_status text not null default 'off',
  add column if not exists wrapped_start  date not null default date '2026-01-01',
  add column if not exists wrapped_end    date not null default date '2026-12-31';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'settings_wrapped_status_chk') then
    alter table public."Settings"
      add constraint settings_wrapped_status_chk check (wrapped_status in ('off', 'testers', 'live'));
  end if;
end $$;

-- 2) Testers -------------------------------------------------------------------
alter table public."Users"
  add column if not exists wrapped_tester boolean not null default false;

-- Users can update their own Users row (username, bio, icon…). This keeps them
-- from switching wrapped_tester on for themselves: only the SQL editor / the
-- service role (no signed-in user) can change it.
create or replace function public.users_guard_wrapped_tester()
returns trigger
language plpgsql
as $$
begin
  if new.wrapped_tester is distinct from old.wrapped_tester
     and coalesce(auth.jwt() ->> 'role', '') in ('authenticated', 'anon') then
    new.wrapped_tester := old.wrapped_tester;
  end if;
  return new;
end;
$$;

drop trigger if exists users_guard_wrapped_tester on public."Users";
create trigger users_guard_wrapped_tester
  before update on public."Users"
  for each row execute function public.users_guard_wrapped_tester();

-- 3) get_wrapped_status() --------------------------------------------------------
-- visible = the status is 'live', or it's 'testers' and this account is a tester.
-- rated   = this user's ratings of movies they watched in the period (needs 15).
create or replace function public.get_wrapped_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  st text;
  d_start date;
  d_end date;
  is_tester boolean := false;
  is_visible boolean := false;
  n_rated int := 0;
begin
  if uid is null then
    return jsonb_build_object('visible', false);
  end if;

  select s.wrapped_status, s.wrapped_start, s.wrapped_end
    into st, d_start, d_end
    from public."Settings" s
    limit 1;
  if st is null then
    return jsonb_build_object('visible', false);
  end if;

  select coalesce(u.wrapped_tester, false) into is_tester from public."Users" u where u.id = uid;
  is_visible := st = 'live' or (st = 'testers' and coalesce(is_tester, false));

  if is_visible then
    select count(*) into n_rated
      from public."Movie Ratings" r
     where r.user_id = uid
       and exists (
         select 1 from public."Watch Logs" w
          where w.user_id = uid
            and w.movie_id = r.movie_id
            and w.watch_date::date between d_start and d_end
       );
  end if;

  return jsonb_build_object(
    'visible', is_visible,
    'status',  st,
    'start',   d_start,
    'end',     d_end,
    'year',    extract(year from d_start)::int,
    'rated',   n_rated,
    'needed',  15
  );
end;
$$;

grant execute on function public.get_wrapped_status() to authenticated;

-- 4) get_wrapped() ---------------------------------------------------------------
-- Everything for the signed-in user's period, as raw rows. Runs as the owner so
-- it can count how many of the movies this user recommended were then rated by
-- the friend they sent them to (other people's ratings are normally hidden); it
-- returns only that count, never the ratings themselves. Every other row is the
-- user's own data or public movie data.
create or replace function public.get_wrapped()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  st text;
  d_start date;
  d_end date;
  is_tester boolean := false;
  result jsonb;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'reason', 'signed_out');
  end if;

  select s.wrapped_status, s.wrapped_start, s.wrapped_end
    into st, d_start, d_end
    from public."Settings" s
    limit 1;
  select coalesce(u.wrapped_tester, false) into is_tester from public."Users" u where u.id = uid;
  if not (st = 'live' or (st = 'testers' and coalesce(is_tester, false))) then
    return jsonb_build_object('ok', false, 'reason', 'not_available');
  end if;

  with
  wl as (
    select w.movie_id, w.watch_date::date as d, w.watch_method as method
      from public."Watch Logs" w
     where w.user_id = uid
       and w.watch_date::date between d_start and d_end
  ),
  mv as (select distinct movie_id from wl)
  select jsonb_build_object(
    'ok',    true,
    'year',  extract(year from d_start)::int,
    'start', d_start,
    'end',   d_end,
    'watches', coalesce((
      select jsonb_agg(jsonb_build_object('movie_id', wl.movie_id, 'date', wl.d, 'method', wl.method) order by wl.d)
        from wl), '[]'::jsonb),
    -- how many times each of these movies was watched BEFORE the period (for rewatches)
    'earlier', coalesce((
      select jsonb_object_agg(x.movie_id, x.n)
        from (select w.movie_id, count(*) as n
                from public."Watch Logs" w
                join mv on mv.movie_id = w.movie_id
               where w.user_id = uid and w.watch_date::date < d_start
               group by w.movie_id) x), '{}'::jsonb),
    'movies', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'tmdb_id', m.tmdb_id, 'title', m.title, 'year', m.release_year,
               'runtime', m.runtime_minutes, 'mpa', m.mpa_rating, 'poster', m.poster_path))
        from public."Movies" m join mv on mv.movie_id = m.id), '[]'::jsonb),
    'ratings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'movie_id', r.movie_id, 'overall', r.overall_rating, 'acting', r.acting_rating,
               'plot', r.plot_rating, 'imagery', r.imagery_rating, 'sound', r.sound_rating,
               'dialogue', r.dialogue_rating, 'pacing', r.pacing_rating, 'tier', r.tier,
               'notes', r.notes))
        from public."Movie Ratings" r join mv on mv.movie_id = r.movie_id
       where r.user_id = uid), '[]'::jsonb),
    'genres', coalesce((
      select jsonb_agg(jsonb_build_object('movie_id', mg.movie_id, 'name', g.name))
        from public."Movie Genres" mg
        join mv on mv.movie_id = mg.movie_id
        join public."Genres" g on g.id = mg.genre_id), '[]'::jsonb),
    'keywords', coalesce((
      select jsonb_agg(jsonb_build_object('movie_id', mk.movie_id, 'name', k.name))
        from public."Movie Keywords" mk
        join mv on mv.movie_id = mk.movie_id
        join public."Keywords" k on k.id = mk.keyword_id), '[]'::jsonb),
    'directors', coalesce((
      select jsonb_agg(jsonb_build_object('movie_id', c.movie_id, 'person_id', p.id, 'name', p.name, 'photo', p.profile_path))
        from public."Movie Crew" c
        join mv on mv.movie_id = c.movie_id
        join public."People" p on p.id = c.person_id
       where lower(c.job) = 'director'), '[]'::jsonb),
    'cast', coalesce((
      select jsonb_agg(jsonb_build_object('movie_id', c.movie_id, 'person_id', p.id, 'name', p.name, 'photo', p.profile_path))
        from public."Movie Cast" c
        join mv on mv.movie_id = c.movie_id
        join public."People" p on p.id = c.person_id), '[]'::jsonb),
    'imdb', coalesce((
      select jsonb_agg(jsonb_build_object('movie_id', e.movie_id, 'rating', e.rating))
        from public."Movie External Ratings" e
        join mv on mv.movie_id = e.movie_id
       where lower(e.source) = 'imdb'), '[]'::jsonb),
    -- the whole Bucket List (newest first), so the watchlist page can show a count + posters
    'bucket', coalesce((
      select jsonb_agg(jsonb_build_object(
               'tmdb_id', m.tmdb_id, 'title', m.title, 'year', m.release_year,
               'poster', m.poster_path, 'added', ml.created_at) order by ml.created_at desc)
        from public."Lists" l
        join public."Movie Lists" ml on ml.list_id = l.id
        join public."Movies" m on m.id = ml.movie_id
       where l.user_id = uid and lower(l.list_name) = 'bucket list'), '[]'::jsonb),
    -- today's "You Might Like" deck (taste-scored, unseen, already released)
    'picks', coalesce((select hr.cards from public."Home Recommendations" hr where hr.user_id = uid), '[]'::jsonb),
    'recs_sent', (
      select count(*) from public."Recommendations" rc
       where rc.from_user_id = uid and rc.created_at::date between d_start and d_end),
    'recs_watched', (
      select count(*) from public."Recommendations" rc
       where rc.from_user_id = uid and rc.created_at::date between d_start and d_end
         and exists (select 1 from public."Movie Ratings" r2
                      where r2.user_id = rc.to_user_id and r2.movie_id = rc.movie_id))
  ) into result;

  return result;
end;
$$;

grant execute on function public.get_wrapped() to authenticated;
