# 2026 Wrapped — task list

Running list of Wrapped ideas and fixes, in Landon's words, to work through next.

- **Prototype:** https://claude.ai/artifact/SP9DomcKawvzDGqMiiruYD (private artifact; re-read it with the Artifact tool, since the local copy lived in a temporary folder)
- **Rules every page follows:** see the `wrapped-design-guidelines` and `wrapped-no-spoilers` memories (no auto-advance: every page waits for a tap, with a tap reminder after 15 s; readability first; a prep text page opens each section; white score + colored tier; made-up data only; playful copy).

## Open

1. **Movie Personality page** — built in version 19 from the table below. **One personality only** (decided 2026-12-03): no runner-up line.

   | Personality | You get it when… | The card shows |
   |---|---|---|
   | The Rewinder | 25%+ of your watches were rewatches | rewatch %, most-rewatched movie and how many times |
   | The Explorer | 14+ of 19 genres, and no genre over 25% of your movies | genres explored, decades covered |
   | The Specialist | one genre is 40%+ of your movies | that genre's share and count, your top-rated movie in it |
   | Front Row | 20%+ of your watches were in a theater | theater trips, % in theaters, busiest theater month |
   | The Time Traveler | 40%+ of your movies came out before 2000 | % from before 2000, oldest movie, favorite decade |
   | Opening Night | 40%+ of your movies came out this year or last | how many new releases, their share of your year |
   | The Marathoner | a 7+ day streak, or 5+ days with 3+ movies | longest streak, most in one day, number of 3+ movie days |
   | The Epic Seeker | average runtime 2h 15m+ | average runtime, longest movie, number over 3 hours |
   | The Tastemaker | sent 10+ recommendations and 3+ got watched | recommendations sent, how many friends watched them |
   | The All-Rounder (fallback) | nothing else triggered | movie count, top genre, favorite movie night |

   The biggest margin past its trigger wins; ties go to table order. Tough Critic / Softie are left out because the "Easy grader or tough critic?" page already gives that verdict. The Essayist was dropped, since a review is required on every rating.
2. **Notes for building the real Wrapped in the app** (decided in the prototype):
   - **Watchlist:** shows both sources, labelled. "On your Bucket List" comes from the user's Bucket List. "Picked for you" comes from the same taste-scored, unseen, already-released deck as the Home "You Might Like" strip, minus anything already on the Bucket List. The "Add these to your Bucket List" button should call `ensureBucketListForUser` + `addMovieToList` for each pick, the same as a right swipe on Discover.
   - **Review words:** use `topReviewWords` from the prototype as written. A word counts once per review. It throws out everyday filler, words every review uses (movie, film, scene, plot, acting…), vague verdict words (good, great, loved…), words from the reviewed movie's own title, numbers, and anything under 3 letters. Plurals fold into the singular.
   - **Share:** removed for now (decided 2026-12-03). The version 21–25 prototype had a "Share your Wrapped" button that drew a story-sized image; bring it back later if wanted.
   - **Headshots:** read `People.profile_path`, the same way the Data Dash now does.

3. **Launch decisions** (answered 2026-12-03):
   - **Palette:** Popcorn. The palette tester is gone from the prototype.
   - **Close button:** yes, top right. It goes back to Home.
   - **How people find it:** super obvious. A banner on Home, a tile in the More menu, and a push notification.
   - **Minimum:** 10 ratings to see a Wrapped at all. Below that, the Home banner shows a progress bar toward 10 instead of hiding.
   - **Share button:** removed for now.
   - **Pages that need more data:** don't skip them automatically yet. Test with real-looking data first and decide later.
   - **Friends' Wrapped and "you vs everyone" stats:** not in the first version.
   - **Dates / launch day:** not decided yet. The build takes the start and end dates as settings, so the cut-off can change without code changes.

4. **Build plan** — **built in the app on 2026-12-03** (not committed or deployed yet; see "To try it" below)

   **Phase 1: the data.**
   - A new SQL function, `get_wrapped(p_start, p_end)`, returns one user's raw rows for the period in a single call:
     - their watches and ratings (all seven scores, tier, notes, quote)
     - each movie's year, runtime, MPA rating, poster, genres, keywords, director and top-billed cast (with headshots)
     - IMDb ratings
     - Bucket List movies
     - the recommendations they sent, and whether each one got watched
   - It runs as the database owner but only ever for the signed-in user. The "your recommendation got watched" count reads other people's ratings, which the normal rules hide.
   - A new `28-wrapped-data.js` turns those rows into every number the pages show. This is the same shape as the prototype's sample data, so the pages carry over unchanged.
   - Doing the math in JavaScript rather than SQL keeps it in one place that's easy to change as pages change. It can also be checked in Node against made-up data.
   - Where each page's numbers come from:
     - **Counts, hours, months, weekdays, streak, busiest day, first movie:** watches in the period.
     - **At home vs in theaters:** `Watch Logs.watch_method`.
     - **"On the big screen" tickets:** the highest-rated movie watched in a theater, and the month with the most theater watches. Both come from `Watch Logs.watch_method` = 'In Theater' plus ratings. There's no streaming-service breakdown, because the app never records which service someone used.
     - **Decades, oldest/newest movie, age ratings:** `Movies`.
     - **Genres, genres explored, highest-rated genre:** `Movie Genres` (the averages need 3+ movies per genre).
     - **Themes:** `Movie Keywords`.
     - **Report card, "plot moves your score", review words:** the user's own ratings and notes.
     - **You vs IMDb, hottest takes:** `Movie External Ratings`.
     - **Directors, actors, best performances:** `Movie Crew` / `Movie Cast` with `People.profile_path` headshots.
     - **Top 10, least favorites, awards:** ratings.
     - **Watchlist:** the Bucket List plus the "You Might Like" deck already stored in `Home Recommendations`.
     - **Personality:** worked out from all of the above, as in the prototype.
   - Which movies count: a movie is in someone's Wrapped if they *watched* it in the period (by watch date). The 10-rating minimum counts ratings of those movies.

   **Phase 2: the player.**
   - The prototype becomes `28-wrapped.js` + `assets/css/wrapped.css`. It opens full screen above everything, like the Lists button, outside the page area.
   - One deliberate exception to the codebase rules: the prototype has hundreds of short helper names (`mask`, `shake`, `$`, `.bar`, `.label`, `.headline`…) that would clash with the app's own. So the file keeps them private and exposes only `openWrapped()` / `closeWrapped()`, and every style is scoped under the Wrapped screen.
   - Back (OS back or the close button) closes it. The app's swipe-back and pull-to-refresh gestures are turned off while it's open, since tapping left already means "previous page".
   - The four fonts (Anton, Archivo, Permanent Marker, Special Elite) load only when Wrapped opens, so the app doesn't start any slower.
   - Posters and headshots come straight from TMDB, which the prototype couldn't do.

   **Phase 3: how people find it.**
   - A Home banner ("Your 2026 Wrapped is here"). For someone under 10 ratings it shows a progress bar toward 10 instead (e.g. "6 of 10 ratings: rate 4 more movies to unlock your Wrapped").
   - A Wrapped tile in the mobile More menu and the desktop More dropdown.
   - A one-time push notification: a new `notify_wrapped_ready` action, run from a new GitHub Actions workflow with a Run button. It sends one push per eligible user, also shows in the Activity inbox, and taps through to `#wrapped`.

   **Phase 4: testing without spoilers.**
   - Your own Wrapped stays unseen. Testing uses a separate test account filled with made-up ratings by a one-off SQL script. It touches nothing of yours. (Guest mode can't be used: its demo id is your real account.)
   - Then check:
     - every page at both phone sizes
     - thin data: no theater trips, a genre with 1–2 movies, ties, no IMDb rating, exactly 10 ratings
     - the push link

   **What got built:**
   - `wrapped.sql`: the Wrapped settings, the tester flag and the two database functions.
   - `assets/js/28-wrapped-data.js`: turns the rows into the page numbers.
   - `assets/js/29-wrapped.js` + `assets/css/wrapped.css`: the story itself, plus the Home banner (with the progress bar under 10 ratings), the More menu tile (mobile and desktop), and Wrapped controls in the Settings page admin panel (Off / Testers / Live + start and end dates).
   - The `notify_wrapped_ready` push action + `.github/workflows/notify-wrapped-ready.yml`.
   - `wrapped_test_seed.sql`: fills a test account.
   - CLAUDE.md is updated.
   - Tested with made-up rows in a headless browser: all pages build at both phone sizes. A thin year (exactly 10 ratings, no theater, no IMDb scores, no reviews, no cast) plays with the pages it has no data for left out.

   **Built differently from the plan:**
   - **Pages with no data at all are left out**, e.g. no IMDb scores means no "hottest takes" or tough-critic page. These pages would otherwise crash or show nothing. Pages with thin-but-present data still play, as decided.
   - **"Plot moves your score most" uses a multiple regression.** A simple per-rating calculation gave every rating about the same big number, so everything read "Deal-breaker". The labels (Deal-breaker / Big deal / Matters some / Barely matters) now compare each rating with an even share of the total.
   - **Home banner titles are "Your Wrapped is here" and "Your Wrapped".** The year sits in the badge next to them.

   **To try it** (nobody sees anything until step 5):
   1. Run `wrapped.sql` in the Supabase SQL editor.
   2. Redeploy `swift-api` (for the push action).
   3. Push the code (the new files and the edits to index.html, 02, 11, 19, 24, 26).
   4. Sign up a test account. Put its email in `wrapped_test_seed.sql` and run that.
   5. In the Settings page admin panel, set Wrapped to **Testers** and Save. Log in as the test account; the banner is at the top of Home.
   6. Optional: run the "Notify: Wrapped is ready" workflow to try the push. In Testers mode it only reaches tester accounts.
   7. Launch day: set Wrapped to **Live**, then run the notify workflow once.


5. **Audio** (decided 2026-12-03; **built straight into the app** on 2026-12-03, at Landon's request, not in the prototype):
   - **Music:** a simple lo-fi backing track made in code (changed 2026-12-03): 8 bars at 100 BPM in F minor (soft electric-piano chords, bass, light swung drums), looping with no gap. No file to download or license. It fades in on the opening page (the "Watch it" tap unlocks sound), pauses when the app is in the background, and fades out on close. Each page starts on the next beat.
     - The first version used a downloaded Pixabay song ("chill 100bpm F minor" by mjmukeshjain). It worked in every test but stayed silent on Landon's computer, and the cause was never found, so it was replaced. Both song files were moved to the Trash.
   - **Sound effects on top**, made in code and tied to each page's animation: projector whir + clapperboard clap on the first page, a whoosh on page changes, ticks on count-ups, pops/thud on the genre bubbles, a red-pen scribble, typewriter + bell, camera flashes, a drumroll + cymbal for the top 3, an envelope rip on awards, a scan + chime on the personality page, applause at the end. One to three per page; the music dips under the biggest moments.
     - Added 2026-12-04: a crackling fire under the "hottest takes" prep page; a camera-flash click on every flash before the actor pages (a fast burst, then slower pops); the slate clap on the directors page; and a sound on every other prep page that matches its animation (tape rewind, old TV switching on, spotlight hum, a whoosh as the words fly in, clock ticks, a scanner, a megaphone chirp, a whoosh + thud as the curtain or split lands, ticking years, censor scribble + rip).
    - Changed 2026-12-04 (his feedback): new rewind sound (a reversed "flashback" swell); no pen sound on the grader or report-card pages; no clap on the directors page; only the first burst of camera flashes clicks; the fire dies down by itself and fades if you leave (it used to cut off dead after 3 s); "The envelope, please" is now a timpani roll in a concert hall that builds into a big hit + crash (he picked it from five samples: snare, timpani, orchestra, tom, brushes) instead of the spotlight hum; the top-3 poster wall clicks once per poster the light passes over (even ones it only brushes) instead of a drumroll; no envelope rip on the awards page; "what kind of movie fan" is now soft blips in the music's key instead of the scanner warble.
   - **Follows the phone's silent switch** (changed 2026-12-03): an iPhone on silent gets no sound, and the mute button next to the X (remembered) turns sound off and on. The first version played through the silent switch using a looping silent sound; that sound was empty, so the browser restarted it endlessly and maxed out the computer's CPU. It was removed.

6. **Maybe later: record which streaming service was used** (not decided; noted 2026-12-03).
   - Today a watch is only "At Home" or "In Theater", so Wrapped can't say where someone streamed.
   - The idea: when someone picks "At home" in the Watch Details popup, show an optional "Which service?" choice (Netflix, Max, Disney+, Rented, Blu-ray…). Save it on the watch log, which needs a new column on `Watch Logs`.
   - It only helps from the day it ships, since past watches can't be filled in. So it could give *next* year's Wrapped a real streaming breakdown, not 2026's.

## Done

_(move items here as they ship)_

In the app (2026-12-04, not pushed yet):
- **Decades chart** fits any number of decades (checked with 1 to 14). Every decade stays on one row; with more than 6 the labels stack as "19/70s" and the numbers shrink to fit.
- **Themes** skip keywords that describe how a movie was made rather than what it's about: animation of any kind, 3D/IMAX/CGI, sequels, remakes, franchises, "based on…", awards, credit scenes, and similar.
- **Every page fits every phone.** Checked all pages at five screen sizes, including the iPhone SE in Safari (375×550), using made-up data with very long titles and names. Fixes:
  - Lists that ran out of room overlapped the text around them (how each rating sways you, highest-rated genre, the ones that missed). The page now shrinks as a whole until nothing overlaps.
  - The opening page's clapper stick swung up through "IN FILM" on 667px-tall phones and shorter. "ROLL IT" now stays on one line too.
  - On short screens the movie count pushed the Hours/Minutes switch off the bottom.
  - Very long titles wrap to two lines or end in "…" instead of running off the page. Theme tapes wrap to two lines and keep their movie count.
- **Full test with two made-up users, one with 10 reviews and one with 500** (2026-12-04). Covered every page at five screen sizes, a check of every number against the raw rows, and a live run of the real Wrapped: sound, mute, hold to pause, tap and arrow-key navigation, every Top 10 sheet, Add to Bucket List, close and reopen. Fixes from it:
  - Words now match their number: "1 movie", "1 day in a row", "1 trip", "1 point", and "Under a day nonstop" for a very light year. The "years between your oldest and newest" line is left out when they're from the same year.
  - The fun conversions keep one decimal under 10 ("0.6 road trips" instead of "0 road trips").
  - Themes also skip places ("Tokyo, Japan", "New York City") and years ("1980s"): those are where and when a movie is set, not what it's about.
  - The #1–#3 movie pages: on short phones the poster pressed into the title. It now sizes to the space it has, and the giant number shrinks with it.
  - On a computer, clicking Top 10 or the sound button stopped the arrow keys from turning pages until you clicked the story again. Fixed.
  - Nothing keeps running after close: no sound, no animation, idle CPU under 1%.
- **Edge-case test with 48 made-up users** (2026-12-04): 10 movies at no more than one a month, 50 in a single month, 120 spread evenly, 200 with a normal spread, 50 all PG-13, 20 on one day, one every day of the year, 2,000 movies, every rating the same, all 100s, all low scores, no posters / runtimes / years / genres / people / IMDb / reviews / keywords, empty or one-movie Bucket List, odd tiers and watch methods, and reviews full of links or code. Every page at five screen sizes plus a recount of every number. Fixes from it:
  - Crashes: no genres (genres page), no release years (decades and personality pages). The personality page no longer adds a fake "Drama" to the data.
  - Pages with nothing real to say are skipped: no runtimes ("0 hours"), every sub-rating averaging the same (report card), an overall score that never changes ("moves your score"), a least favorite that isn't below average, all-tied genre / director / actor scores, an empty Bucket List with no picks. An intro page goes with its page (the hottest-takes intro, the grading intro, the watchlist intro).
  - Small text fixes: no stray "·" when a year or director is missing, "2h" instead of "2h 0m", no "BOOM!.", thousands separators on 4-digit counts, a one-movie Bucket List says "has been on your list" instead of "waited the longest", personality receipts drop zero rows ("0 days with 3+ movies"), review words ignore links, long titles on the directors page wrap instead of being cut off, and a 2,000-movie count fits its row.
  - The Top 10 button only shows when the list has more than the 5 the page already shows (decided 2026-12-04). Setting words like "island", "desert", "small town" and "outer space" stay as themes (decided 2026-12-04).

In the prototype as version 27 (2026-12-03): "Where you watched" no longer shows streaming services, since the app doesn't record them. Below the at-home vs in-theaters split, two ticket stubs slide in under "On the big screen": the best movie seen in a theater (sample: *Marty Supreme*, 89%, A-Tier, with its poster) and the busiest month at the movies (July, 4 trips).

In the prototype as version 26 (2026-12-03): the finale's "Share your Wrapped" button and its share sheet are removed.

In the prototype as version 25 (2026-12-03): the Popcorn palette is now built in and the palette tester button is gone. A close (X) button sits in its place, top right. In the app it goes back to Home; in the prototype it starts the story over.

In the prototype as version 24 (2026-12-03), waiting on Landon's review:

- **Genres page closing line redesigned.** The four lines of same-looking text are now a big "14" with "of 19 genres explored", a meter with one slot per genre (14 fill in as the number counts up), and "Never touched" followed by the skipped genres as dashed chips (Adventure, Horror, Sci-Fi, TV Movie, War).
- **Report card and tough critic split into two pages** (now 40 pages):
  - **"How you rate"** keeps the report card on its own page, at full size, headlined "Teacher's pet: Sound" (the rating you score highest). The footer about the most lenient and strictest ratings stays. Its prep page now reads "Let's grade *your grading*", since "Are you a tough grader?" is answered on the IMDb page instead.
  - **"The movies"**: "Easy grader or tough critic?" (the circled verdict + the You vs IMDb card) now sits right after the hottest takes page, since both compare your scores with IMDb's. Order: *Hottest takes* → hottest takes → easy grader or tough critic? → least favorites.

In the prototype as version 23 (2026-12-03), waiting on Landon's review:

- **No auto-advance.** Every page, including the first, stays up until you tap. The top bar for the current page fills while its animation plays and never moves you on. After 15 s without a tap, a small "Tap to continue" pill ("Tap to start" on the first page) drops in beside the palette button with a hand that taps and ripples. It sits in the empty slot the pause button used to use, so it never covers a page's text. Any tap or key hides it and restarts the 15 s. It never shows on the last page. The pause button and the P key are gone, since there's nothing to pause.
- **Grader page redone around IMDb.** The repeated "Easy grader or tough critic?" headline is gone (the prep page right before already asks it), along with the small "below IMDb" line. The circled verdict now sits on top of a large "You vs IMDb" card: your average and IMDb's average on the same movies (79.8 vs 84.4) with the gap between them (−4.6 points), then "94 of 147 movies, you scored lower than IMDb" and a bar split into lower, about the same (within 2 points) and higher. The report card is smaller underneath. The overlapping "Tougher / Avg / Easier" labels are now just "Tougher" and "Easier". The footer now reads "You're most lenient on sound, about 4 points above the rest, and strictest on cinematography, about 7 points below." Here "the rest" means the average of the other five categories.
- **"Plot moves your score most" redone.** The +10 sliders are gone. Each rating is now its name with its label beside it (Deal-breaker / Big deal / Matters some / Barely matters), then one solid bar colored by that label (red / yellow / cream / dim) with the points at its tip ("+7.2 pts"). The lead is two short lines that no longer wrap awkwardly.
- **Real build note:** the IMDb card needs, per user, the average IMDb score of the movies they rated, plus a count of movies they scored more than 2 points below, within 2 points of, and more than 2 points above IMDb.

In the prototype as version 22 (2026-12-03), waiting on Landon's review:

- **New page order: least exciting first, the big stuff at the end.** It's now 39 pages instead of 49 (prep pages in italics):
  - **Warm-up:** *Back to the beginning* → first movie → movie count → time comparisons → age ratings → *When you pressed play* → busiest month → where you watched → favorite decade.
  - **Your taste:** *You definitely had a type* → top genres → highest-rated genre → themes.
  - **How you rate:** *Tough grader* → report card → plot moves your score → *A lot to say* → review words.
  - **The people:** *Meet your crew* → most-watched directors → highest-rated directors → *Stars of your year* → most-watched actors → best performances.
  - **The movies:** *Hottest takes* → hottest takes → least favorites → *The envelope, please* → #3, #2, #1 → top 5 → awards.
  - **Big finish:** *What kind of fan* → personality → *The story isn't over* → 2027 watchlist → finale.
- **Prep pages cut from 20 to 11.** "You had a type" dropped its "But".
- **"Genres explored" merged into top genres** as its closing line: "You explored 14 of 19 genres. Never touched: …". "Busiest month" and "Where you watched" stay separate pages, as decided.

In the prototype as version 21 (2026-12-03), waiting on Landon's review:

- **Watchlist page, two sources.** "On your Bucket List" (a count, 3 posters and a "+20 more" tile) and "Picked for you" (3 algorithm picks, each with a "% match" badge), each under its own labelled tag. The "Add these 3 to your Bucket List" button gives each pick a green check, counts the Bucket List up from 23 to 26, and turns into "Added to your Bucket List".
- **Most-used review words now use a real filler filter** (`topReviewWords`), run on sample review notes. The page shows "in 12 of your reviews" instead of raw totals. The sample was checked in Node: the top words come out as incredible, beautiful, funny, soundtrack, perfect, tense, slow, with no filler. Reviews of movies the watchlist calls unwatched were removed from the sample.
- **Finale share button.** "Share your Wrapped" makes a story-sized (1080×1920) image of the finale card: the #1 poster, movies, hours, top genre, director, actor and personality, in the current palette. It opens the phone's share sheet when available; otherwise the image shows in a sheet to press and hold to save. The image was checked with a headless render.

Shipped to the app as Release v158 (2026-12-03):

- **Real headshots for every user.** `People.profile_path` is now saved during movie sync, and existing people were backfilled by TMDB id (9,100+ people; about 87% have a TMDB photo). The Data Dash reads the stored photo, and people with no TMDB photo get initials instead of a guess. The real Wrapped people pages should read `People.profile_path` the same way.

In the prototype as version 20 (2026-12-03), waiting on Landon's review:

- **Every page fits the screen — checked, not guessed.** A headless-Chrome audit renders all 49 pages at their final animation state at 375×667 (9:16: iPhone SE and the desktop view), 390×844 (modern iPhone) and 400×640 (squat window). It flags anything off-screen, clipped, under the pause/palette buttons, or shrunk too small. Result: zero issues on both phone shapes. In the squat window four pages scale down 1–11% instead of cutting off.
  - Fixed along the way: the "ones that missed" footer, the safety-net shrink sliding headlines under the buttons, and the "Plot moves your score" category names (now on their own full-width line, so "Cinematography" fits at full size).
- **Top 5 summary + top 3 movie pages:** the score no longer sits at "0%" before the poster lands; it appears and counts up only when its poster does.
- **Award labels:** they were tiny because the trophy icon made the box look too tall, so every label shrank to the minimum. Now a small "BEST" sits above a large category name, and all six match the size "Cinematography" needs.

In the prototype as version 19 (2026-12-03), waiting on Landon's review:

- **Real CinemaTracker logo on the intro.** The film-strip mark races in from the left, then the "CINEMA TRACKER" wordmark settles under it. The tag beside it now just says "presents". The card back on the personality page uses the same mark.
- **Footers that repeated the data were replaced with new information:**
  - Plot page: "To you, plot matters 8× as much as sound."
  - Least favorites: "That's 42 points below your average movie. Ouch."
  - Report card: "Sound gets 9.6 more points from you than cinematography does."
  - The genre bubble page's footer was dropped; the bubbles already show it.
- **Nothing gets cut off any more, on any page.** Every title, name, category label, headline and prep-page line is shrunk step by step until it fits its box. No more "Cinematog…", and long movie titles shrink instead of being cut off. The pause/palette buttons no longer overlap page labels.
- **The cast & crew section, rebuilt with real headshots** (from the same TMDB photos the Data Dash shows):
  - **"Time to meet your crew"** (megaphone prep page; replaces "Let's roll the credits"), then:
    - **Most-watched directors:** #1 on a director's slate that claps shut (photo, movies, hours, average score, favorite of theirs), then #2–5.
    - **Highest-rated directors:** your average score for their movies (2+), as bars with photos.
  - **"And now, the stars of your year"** (camera-flash prep page), then:
    - **Most-watched actors:** a polaroid for #1 that develops as it lands (movies together, hours on screen, average score, favorite), with four smaller polaroids below.
    - **Your best performances:** actors ranked by the Acting score you gave their movies (2+), on a podium, with #4–5 below.
  - Every people page has a Top 10 button with photos.
- **Personality page rebuilt** with one rule: the card shows only the stats that earned it. With the made-up data it lands on **The Time Traveler**, because 45% of the movies came out before 2000. Its proof is that 45%, the oldest movie (The Godfather, 1972) and the favorite decade (1980s); no rewatch % or vs-IMDb.
- **Watchlist page:** it now reads "Your watchlist for 2027 · 23 movies are waiting on your Bucket List. Start with these:", so it no longer sounds like 2027 releases, and it shows real posters (Parasite, Whiplash, The Shawshank Redemption, Casablanca, Arrival).

In the prototype as version 18 (2026-12-03), waiting on Landon's review (all made-up data):

- **Red pen 2× faster:** the verdict circle now draws in 0.75 s, and the report-card marks and prep-page circle are about twice as fast.
- **New pages (each with a prep page unless noted):**
  - **Themes** (prep: "But what were your movies actually about?" with a sweeping magnifying glass). The top theme is big ("Friendship, in 31 of your 147 movies"), four more appear as label-maker tape strips, and the footer gives the favorite theme ("Heist movies averaged 88.4"). It sits after the genre pages.
  - **Least favorites** (prep: "Not every movie was a hit…" with a thumbs-down that drops in). Bottom 5 in grayscale; the worst one drops in and gets a red "PASS" stamp; the score is white and the tier colored. It sits after Hottest Takes.
  - **Your own awards show** (prep: "And now… your own awards show" with parting curtains). Best Acting / Plot / Cinematography / Sound / Dialogue / Pacing flip open one by one, each with its winner, poster and score. It sits after the top 5. The made-up sub-scores were adjusted so six different movies win.
  - **Top directors + top actors** (one prep: "Let's roll the credits", with faint credits scrolling):
    - Directors: #1 with a fan of their posters, then rows for #2–5, plus a Top 10 button.
    - Actors: "Starring" with an end-credits roll, plus a Top 10 button.
  - **Most-used review words** (prep: "You had a lot to say this year", typed with a blinking cursor). The word of the year is typed out on a sheet of paper, then the next six words appear with counts, then a total-words line.
  - **Coming in 2027** (prep: "But the story isn't over…" on the old TV). A "Coming soon / In 2027" marquee, 5 typographic posters from the Bucket List, and the movie that's waited longest. It sits after the personality page.
  - **Finale** (no prep): "That's a wrap", with a confetti burst and a summary card (#1 movie poster, movies, hours, top genre, go-to director, most-watched actor, personality). "See you in 2027" closes it. This is the last page, and it stays up until you tap.
- **Data fix:** the oldest movie is now The Godfather (1972), whose poster is on the wall.

In the prototype as version 16 (2026-12-03), waiting on Landon's review:

- **Dropped "How much each one sways you"** — makes-or-breaks is now just the "Plot moves your score most" page.
- **Red pen actually draws now** — Safari ignores `pathLength` when dashing a stroke, so the "dash" was a fine dotted line that just popped in. Each stroke is now dashed by its real measured length.

In the prototype as version 15 (2026-12-03):

- **Makes or breaks it** — after the prep page come two pages, chosen from three trial versions (the "7 in 10" one was dropped):
  - **"How much each one sways you"** — for each rating, two number chips show your average score for movies that were weak vs great at it, plus the jump and a plain label. Same wording as version 13.
  - **"Plot moves your score most"** — "Every time you scored one of these 10 points higher, your overall score went up by about…", with a slider pushed +10 and a bar per rating.
- **Headline fix** — headlines with a highlighted word were showing raw `class="hl">` text, because the word-by-word animation split the tag apart. Each headline line now animates as one piece.
- **Prep page circle is back** — "Are you a tough grader?" is set a little smaller so the red circle can clear it, and the circle draws slowly (1.6 s) with no starting dot.

In the prototype as version 14 (2026-12-03), waiting on Landon's review:

- **Reworded "Now for the movies that stuck with you."** A high rating doesn't mean a movie stuck with you, so it's now "The envelope, please… your top-rated movies of 2026".
- **Red pen, done properly:**
  - Strokes have flat ends and stay hidden until they start, so no dot shows before the line.
  - They draw slowly enough to follow (the verdict circle takes 1.5 s).
  - Each one is redrawn at its real pixel size, so the line is one even thickness.
  - The verdict circle is drawn ~1.55× the word, so it clears the corners of "TOUGH CRITIC" instead of cutting through them.
  - The notebook prep page now underlines "tough" and "grader?" one at a time instead of circling the whole sentence.

In the prototype as version 13 (2026-12-03), waiting on Landon's review:

- **Pause button** — a round button next to the palette button (or the P key) stops the page timer, so the story stays on the current page until it's pressed again. The page's animation still plays, tapping still moves between pages, and the pause carries over to the next page.
- **"What you notice most" replaced** — a high average doesn't mean you *notice* a category more. The sub-ratings now get two treatments, and Landon chose to keep both:
  - **What makes or breaks it** (prep: "What makes or breaks a movie for you?" over a bouncing equalizer), now two pages, with no percentages:
    - Page 1: "Plot makes or breaks it". It shows your average score when the plot was great (90.8) vs. weak (62.9), a 28-point swing, then a real example: Endgame had great cinematography and sound, but a weak plot, and you gave it 52%.
    - Page 2: "How much each one sways you". Each category is a dumbbell from your average when it was weak to your average when it was great, with a plain label (Deal-breaker / Big deal / Matters some / Barely matters).
    - How it's calculated: for each category, split your movies into the top and bottom third by that category and compare their overall scores. It needs about 15+ ratings to mean anything.
  - **Easy grader or tough critic?** (prep: "Are you a tough grader?" on notebook paper): a verdict from your scores vs. IMDb, then a report card marked up in red pen. The red pen strokes no longer show a dot before they draw, and the verdict is sized so it and its circle stay on screen.

In the prototype as version 11 (2026-12-03), waiting on Landon's review:

- **Streaming bars** — the brand color is no longer painted under a grey cover (its edges were bleeding through at the rounded corners). The bars are plain grey until the color wipes in.
- **Fun time comparisons (his picks)** — "In those 289 hours…": miles Earth traveled around the Sun, road trips from LA to New York, times the Titanic could have sunk, and years that would pass on Earth from Miller's planet (Interstellar). Each is worked out from the total minutes.
- **Genre percentages** — each genre bubble's big number is now its % of your movies, with the count underneath. The footer adds "That's 26% of everything you watched", and the Top 10 sheet shows % plus the count.
- **New page: highest-rated genre** — comes right after the genre bubbles, with no prep page in between since it's the same subject. Every genre with 3+ movies is plotted against your own average rating: dots slide right of the line when you rate that genre above your norm and left when below. The top genre gets the big name, and the footer contrasts it with the most-watched one ("Comedy got the most screen time. Animation got the best scores.").
- **Oldest and newest movie** — both are on the decade page now, side by side, under "52 years between your oldest and newest". The fake oldest movie was changed to 1974 so it matches the decades shown.
- **Top 3 movie pages** — removed the full-page shake after the poster lands.

In the prototype as version 10 (2026-12-03):

- **Page timing** — every prep text page runs 7.5 s and every data page 10 s. To fit, these animations were tightened so everything lands by about 7.5 s: the movie count, when you pressed play, where you watched, and the top 3 movie pages (the reveal after the poster wall plays at 0.65× its old spacing).
- **Age-rating split moved to its own page** — it sits after the decade page, behind a new prep page "How grown-up did your year get?" (black censor bars peel off the words). The chart is new: "Your year was rated" with the most common rating stamped down like a rubber stamp, then a ladder of every rating from G at the top to NC-17 at the bottom. Each row shows its count and %, and the colors run cool to hot. The closing line is "42 movies were rated R or higher. Not for the kids' table." (With no R movies it says "Not one R-rated movie all year. Squeaky clean.")
- **Film grain** — turned down again, from 0.097 to 0.065 opacity.
- **Hottest takes wording** — the kicker is now built from both numbers. Each score maps to a feeling (loved / liked / shrugged at / disliked / hated), so 94 vs IMDb 81 reads "Everyone liked it. You loved it." and 52 vs 81 reads "Everyone liked it. You disliked it."
- **"Top marks" readability** — the movie pages show "TOP MARKS  Cinematography | 92%", with the score set apart behind a divider. The Top 10 sheet reads "Top marks · Cinematography 92%".

In the prototype as version 9 (2026-12-03):

- **"When you pressed play" page** — every month bar shows its count with a 3-letter month label, plus the average month under the peak. Weekdays are now tiles with counts instead of dots. Two record cards were added: longest streak and most movies in one day.
- **Where you watched page** — the streaming bars grow in grey with no names, then wipe to reveal each service from #5 up to #1. Added a big "8% seen in theaters" stat under the home/theater split.
- **Reworded "Old classics or new releases?"** — it's now "Where did your time machine keep landing?" The year counter spins backwards and lands on "????".
- **Decade page charts** — each decade bar shows its count, the labels show the full decade (1980s), and the favorite decade shows its share of the year. (The age-rating bar has since moved to its own page.)
