-- =====================================================================
-- People photos: store each person's TMDB headshot on the People row.
-- Run once (idempotent). Then redeploy swift-api, then run the
-- "Backfill people photos" GitHub workflow once.
--
-- Why: headshots used to come from the swift-api `person` action, which
-- searches TMDB BY NAME and keeps only people whose known_for_department
-- matches. That misses people TMDB files under another department (e.g. a
-- director listed as "Writing") and can pick the wrong person when two
-- people share a name. The movie sync already receives every cast/crew
-- member's profile_path from TMDB credits; now it keeps it.
--
--   profile_path        TMDB path like '/abc123.jpg' (null = no photo on TMDB)
--   profile_checked_at  when we last asked TMDB; null = never asked yet.
--                       A row with profile_checked_at set and profile_path
--                       null means TMDB genuinely has no photo: show
--                       initials, never another person's photo.
-- =====================================================================

alter table public."People" add column if not exists profile_path text;
alter table public."People" add column if not exists profile_checked_at timestamptz;

-- The backfill walks the never-checked rows, oldest first.
create index if not exists people_profile_unchecked_idx
  on public."People" (created_at)
  where profile_checked_at is null;

-- ---------------------------------------------------------------------
-- get_person_photos(p_names, p_role)
-- For each name, the photo of the People row with that name that the
-- caller actually watched in that role (their own rated movies first),
-- so a shared name never borrows someone else's face.
--   p_role: 'directing' (Movie Crew, job = Director) or 'acting' (Movie Cast);
--           anything else matches either.
-- Returns only public fields (name, TMDB id, photo path), so it is safe as
-- SECURITY DEFINER; it reads the caller's own Movie Ratings via auth.uid().
-- ---------------------------------------------------------------------
create or replace function public.get_person_photos(p_names text[], p_role text default null)
returns table (name text, tmdb_person_id bigint, profile_path text, checked boolean)
language sql
stable
security definer
set search_path = public
as $$
  with cand as (
    select
      p.id,
      p.name,
      p.tmdb_person_id::bigint as tmdb_person_id,
      p.profile_path,
      p.profile_checked_at,
      exists (
        select 1
        from "Movie Ratings" r
        where r.user_id = auth.uid()
          and (
            (coalesce(lower(p_role), '') <> 'acting' and exists (
              select 1 from "Movie Crew" cr
              where cr.person_id = p.id and cr.movie_id = r.movie_id and lower(cr.job) = 'director'))
            or
            (coalesce(lower(p_role), '') <> 'directing' and exists (
              select 1 from "Movie Cast" mc
              where mc.person_id = p.id and mc.movie_id = r.movie_id))
          )
      ) as mine
    from "People" p
    where p.name = any(p_names)
  )
  select distinct on (cand.name)
    cand.name,
    cand.tmdb_person_id,
    cand.profile_path,
    cand.profile_checked_at is not null as checked
  from cand
  order by cand.name, cand.mine desc, (cand.profile_path is not null) desc, cand.id;
$$;

grant execute on function public.get_person_photos(text[], text) to anon, authenticated;
