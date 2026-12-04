        // ============================================================================
        // Wrapped — the data side.
        //
        // fetchWrappedStatus() asks the database whether this user can see Wrapped and
        // how many of the 10 required ratings they have (the Home banner + More tile use
        // it). fetchWrappedData() pulls the user's raw rows for the period in ONE call
        // (the get_wrapped() SQL function, wrapped.sql) and buildWrappedData() turns them
        // into the exact shape the pages read (the same shape as the prototype's sample
        // data), so the page code in 29-wrapped.js didn't have to change.
        //
        // Doing the math here rather than in SQL keeps it in one place that's easy to
        // change as pages change. buildWrappedData() is a pure function of the raw rows,
        // so it can be checked in Node against made-up rows.
        // ============================================================================

        const WRAPPED_MIN_RATINGS = 10;
        const WRAPPED_IMG = 'https://image.tmdb.org/t/p/';
        const WRAPPED_ALL_GENRES = ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Mystery', 'Romance', 'Science Fiction', 'TV Movie', 'Thriller', 'War', 'Western'];
        const WRAPPED_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        const WRAPPED_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        // TMDB keywords that describe how a movie was made, released or sold, not what it's about.
        // Exact names here; the patterns below catch the families ("3d animation", "spin off", "sequel to …").
        const WRAPPED_META_KEYWORDS = new Set([
            'woman director', 'female director', 'directorial debut', '3d', 'imax', 'independent film', 'short film',
            'silent film', 'black and white', 'anime', 'cartoon', 'live action', 'biography', 'biopic', 'musical',
            'stop motion', 'claymation', 'rotoscoping', 'motion capture', 'mockumentary', 'found footage',
            'tv movie', 'b movie', 'cult film', 'student film', 'experimental film', 'art house', 'arthouse',
            'low budget', 'no budget', 'true story', 'inspired by true events', 'inspired by real events',
            'loosely based on', 'film adaptation', 'adaptation', 'reimagining', 'trilogy', 'anthology',
            'direct to video', 'straight to video', 'dubbed', 'subtitled', 'foreign film', 'remastered',
        ]);
        const WRAPPED_META_KEYWORD_PATTERNS = [
            /animat/,                                                              // animation, 3d animation, animated, …
            /\b(cgi|2d|3d|imax|70mm|35mm|16mm|dolby|4k)\b/,
            /\b(sequel|prequel|remake|reboot|spin[ -]?off|crossover|franchise)\b/,
            /\b(cinematic|shared|extended) universe\b|\(mcu\)|\(dceu\)/,
            /stinger|credits? scene|post[ -]?credits|mid[ -]?credits/,
            /^based on /,
            /\b(oscar|academy award|golden globe|cannes|sundance|film festival|award winner|award nominee)\b/,
            // where or when it's set is not what it's about: TMDB writes places as "tokyo, japan", and has "1980s"
            /, /,
            /^\d{3,4}s?$/,
            /^(new york city|new york|manhattan|brooklyn|los angeles|hollywood|las vegas|san francisco|chicago|boston|washington d\.?c\.?|miami|new orleans|london|paris|tokyo|rome|berlin|moscow|hong kong|seoul|mumbai|sydney|mexico city|texas|california|new jersey|florida|alaska|england|scotland|ireland|france|italy|germany|japan|china|russia|india|mexico|australia|africa|europe|usa|united states)$/,
        ];
        function wrappedIsMetaKeyword(k) {
            return WRAPPED_META_KEYWORDS.has(k) || WRAPPED_META_KEYWORD_PATTERNS.some((re) => re.test(k));
        }
        // the six ratings, by the names the pages use → the Movie Ratings column
        const WRAPPED_SUBS = { Acting: 'acting', Plot: 'plot', Cinematography: 'imagery', Sound: 'sound', Dialogue: 'dialogue', Pacing: 'pacing' };

        let wrappedStatusCache = null; // { uid, at, status }
        let wrappedDataCache = null;   // { uid, at, data }

        function wrappedSignedInUserId() {
            // guest mode borrows the demo account, which must never show someone's Wrapped
            if (typeof guestMode !== 'undefined' && guestMode) return null;
            if (typeof cachedIsAuthed !== 'undefined' && !cachedIsAuthed) return null;
            return (typeof cachedAuthUser !== 'undefined' && cachedAuthUser && cachedAuthUser.id) || null;
        }

        // { visible, status, start, end, year, rated, needed } — visible:false when signed out,
        // in guest mode, while Wrapped is off, or when the SQL hasn't been run yet.
        async function fetchWrappedStatus({ force = false } = {}) {
            const uid = wrappedSignedInUserId();
            if (!uid || !supabaseClient) return { visible: false };
            if (!force && wrappedStatusCache && wrappedStatusCache.uid === uid && Date.now() - wrappedStatusCache.at < 5 * 60 * 1000) {
                return wrappedStatusCache.status;
            }
            try {
                const { data, error } = await supabaseClient.rpc('get_wrapped_status');
                if (error || !data) return { visible: false };
                const status = { ...data, visible: data.visible === true, rated: Number(data.rated) || 0, needed: Number(data.needed) || WRAPPED_MIN_RATINGS };
                wrappedStatusCache = { uid, at: Date.now(), status };
                return status;
            } catch (_) {
                return { visible: false };
            }
        }

        function invalidateWrappedCache() {
            wrappedStatusCache = null;
            wrappedDataCache = null;
        }

        // The page data for the signed-in user, or { ok:false, reason } when it isn't available.
        async function fetchWrappedData({ force = false } = {}) {
            const uid = wrappedSignedInUserId();
            if (!uid || !supabaseClient) return { ok: false, reason: 'signed_out' };
            if (!force && wrappedDataCache && wrappedDataCache.uid === uid && Date.now() - wrappedDataCache.at < 10 * 60 * 1000) {
                return { ok: true, data: wrappedDataCache.data };
            }
            const { data: raw, error } = await supabaseClient.rpc('get_wrapped');
            if (error) throw error;
            if (!raw || raw.ok !== true) return { ok: false, reason: (raw && raw.reason) || 'not_available' };
            const data = buildWrappedData(raw);
            if (data.ratedCount < WRAPPED_MIN_RATINGS) return { ok: false, reason: 'too_few', rated: data.ratedCount };
            wrappedDataCache = { uid, at: Date.now(), data };
            return { ok: true, data };
        }

        // ---------- small helpers ----------
        const wrappedRound1 = (x) => Math.round(x * 10) / 10;
        const wrappedMean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
        const wrappedNum = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
        function wrappedTierLetter(tier, score) {
            const t = String(tier || '').trim().charAt(0).toUpperCase();
            if ('SABCDF'.includes(t) && t) return t;
            const s = Number(score);
            if (!Number.isFinite(s)) return 'C';
            return s >= 90 ? 'S' : s >= 80 ? 'A' : s >= 70 ? 'B' : s >= 60 ? 'C' : s >= 50 ? 'D' : 'F';
        }
        function wrappedSvgUri(svg) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); }
        const wrappedXml = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        // a plain poster card with the title, for the rare movie with no poster
        function wrappedPosterFallback(title) {
            return wrappedSvgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300"><rect width="200" height="300" fill="#2a211b"/><rect x="10" y="10" width="180" height="280" rx="8" fill="none" stroke="#ff5a1f" stroke-width="3"/><text x="100" y="155" fill="#fff8ec" font-family="Arial, sans-serif" font-size="18" font-weight="700" text-anchor="middle">${wrappedXml(String(title || '').slice(0, 18))}</text></svg>`);
        }
        // initials on a colored circle, for people with no headshot
        function wrappedInitialsFace(name) {
            const parts = String(name || '?').trim().split(/\s+/);
            const ini = ((parts[0] || '?').charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase();
            return wrappedSvgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#0f5a5f"/><text x="100" y="125" fill="#fff8ec" font-family="Arial, sans-serif" font-size="78" font-weight="800" text-anchor="middle">${wrappedXml(ini)}</text></svg>`);
        }
        const wrappedPoster = (m, size = 'w342') => (m && m.poster ? WRAPPED_IMG + size + m.poster : wrappedPosterFallback(m && m.title));
        const wrappedFace = (p) => (p && p.photo ? WRAPPED_IMG + 'w185' + p.photo : wrappedInitialsFace(p && p.name));
        function wrappedKeywordLabel(k) {
            const s = String(k || '').trim();
            return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
        }
        const wrappedDayIndex = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
        const wrappedDayNumber = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };

        // "When you rated one of these 10 points higher, your overall score went up by about…"
        // Every sub-score rises and falls with the overall score, so a simple line of best fit per
        // rating gives every rating about the same big number. This fits all six at once
        // (multiple regression), so each number is that rating's OWN pull on the overall score with
        // the other five held equal. A small ridge penalty keeps it steady when the six move together
        // or there are only 10-15 ratings. Negative pulls show as 0 ("barely matters").
        // Returns { Acting, Plot, … } in overall points per +10 on that rating (roughly sums to 10).
        function wrappedSubSlopes(rows) {
            const labels = Object.keys(WRAPPED_SUBS), k = labels.length;
            const data = rows.filter((r) => r.y != null && r.xs.every((x) => x != null));
            const zero = Object.fromEntries(labels.map((l) => [l, 0]));
            if (data.length < 8) return zero;
            const my = wrappedMean(data.map((r) => r.y));
            const mx = labels.map((_, j) => wrappedMean(data.map((r) => r.xs[j])));
            // XᵀX and Xᵀy on centered values
            const A = Array.from({ length: k }, () => Array(k).fill(0)), b = Array(k).fill(0);
            data.forEach((r) => {
                const x = r.xs.map((v, j) => v - mx[j]), y = r.y - my;
                for (let i = 0; i < k; i++) { b[i] += x[i] * y; for (let j = 0; j < k; j++) A[i][j] += x[i] * x[j]; }
            });
            const trace = A.reduce((a, row, i) => a + row[i], 0);
            if (!(trace > 0)) return zero;
            const lambda = 0.05 * trace / k;
            for (let i = 0; i < k; i++) A[i][i] += lambda;
            // solve A·w = b (Gaussian elimination with partial pivoting)
            const M = A.map((row, i) => [...row, b[i]]);
            for (let c = 0; c < k; c++) {
                let p = c;
                for (let r = c + 1; r < k; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
                if (Math.abs(M[p][c]) < 1e-9) return zero;
                [M[c], M[p]] = [M[p], M[c]];
                for (let r = 0; r < k; r++) {
                    if (r === c) continue;
                    const f = M[r][c] / M[c][c];
                    for (let j = c; j <= k; j++) M[r][j] -= f * M[c][j];
                }
            }
            return Object.fromEntries(labels.map((l, i) => [l, Math.max(0, wrappedRound1(M[i][k] / M[i][i] * 10))]));
        }

        // ---------- raw rows → page data ----------
        function buildWrappedData(raw) {
            const year = Number(raw.year) || new Date().getFullYear();
            const movies = new Map((raw.movies || []).filter((m) => m && m.id).map((m) => [m.id, {
                id: m.id, tmdb_id: m.tmdb_id, title: String(m.title || 'Untitled'), year: wrappedNum(m.year),
                runtime: wrappedNum(m.runtime) || 0, mpa: String(m.mpa || '').trim(), poster: m.poster || null,
            }]));
            const ratings = new Map();
            (raw.ratings || []).forEach((r) => {
                if (!r || !movies.has(r.movie_id)) return;
                const overall = wrappedNum(r.overall);
                if (overall == null) return;
                ratings.set(r.movie_id, { ...r, overall });
            });
            const watches = (raw.watches || [])
                .filter((w) => w && movies.has(w.movie_id) && w.date)
                .map((w) => ({ id: w.movie_id, date: String(w.date).slice(0, 10), theater: /theat/i.test(String(w.method || '')) }))
                .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
            const ids = [...new Set(watches.map((w) => w.id))];
            const rated = ids.filter((id) => ratings.has(id));
            const M = (id) => movies.get(id);
            const score = (id) => (ratings.has(id) ? ratings.get(id).overall : null);
            const tierOf = (id) => wrappedTierLetter(ratings.get(id) && ratings.get(id).tier, score(id));
            const sub = (id, key) => wrappedNum(ratings.get(id) && ratings.get(id)[key]);

            // per-movie lookups
            const byMovie = (rows) => {
                const map = new Map();
                (rows || []).forEach((r) => { if (r && movies.has(r.movie_id)) { if (!map.has(r.movie_id)) map.set(r.movie_id, []); map.get(r.movie_id).push(r); } });
                return map;
            };
            const genresOf = byMovie(raw.genres), keywordsOf = byMovie(raw.keywords), directorsOf = byMovie(raw.directors), castOf = byMovie(raw.cast);
            const imdbOf = new Map();
            (raw.imdb || []).forEach((r) => { const v = wrappedNum(r && r.rating); if (v != null && v > 0 && movies.has(r.movie_id)) imdbOf.set(r.movie_id, v); });
            const watchesOf = new Map();
            watches.forEach((w) => watchesOf.set(w.id, (watchesOf.get(w.id) || 0) + 1));
            const lastWatch = new Map();
            watches.forEach((w) => lastWatch.set(w.id, w.date));
            const directorName = (id) => ((directorsOf.get(id) || [])[0] || {}).name || '';

            // ---------- counts + time ----------
            const minutes = watches.reduce((a, w) => a + (M(w.id).runtime || 0), 0);
            const theater = watches.filter((w) => w.theater).length;

            // ---------- the first movie of the year (the first watch of a movie they rated) ----------
            const fw = watches.find((w) => ratings.has(w.id)) || watches[0];
            const fm = fw ? M(fw.id) : null;
            const first = fm ? {
                title: fm.title, year: fm.year || '', director: directorName(fm.id), watched: fw.date,
                method: fw.theater ? 'In a theater' : 'At home', runtime: fm.runtime, score: score(fm.id) ?? 0,
                tier: tierOf(fm.id), poster: wrappedPoster(fm),
            } : null;

            // ---------- genres ----------
            const genreCount = new Map(), genreScores = new Map();
            ids.forEach((id) => {
                const names = [...new Set((genresOf.get(id) || []).map((g) => String(g.name || '').trim()).filter(Boolean))];
                names.forEach((g) => {
                    genreCount.set(g, (genreCount.get(g) || 0) + 1);
                    if (score(id) != null) { if (!genreScores.has(g)) genreScores.set(g, []); genreScores.get(g).push(score(id)); }
                });
            });
            const genres = [...genreCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
            const explored = WRAPPED_ALL_GENRES.filter((g) => genreCount.has(g));
            const genreAvg = {};
            genreScores.forEach((xs, g) => { genreAvg[g] = wrappedRound1(wrappedMean(xs)); });

            // ---------- when ----------
            const months = Array(12).fill(0);
            const weekdayCounts = Array(7).fill(0);
            const perDay = new Map();
            watches.forEach((w) => {
                months[Number(w.date.slice(5, 7)) - 1]++;
                weekdayCounts[wrappedDayIndex(w.date)]++;
                perDay.set(w.date, (perDay.get(w.date) || 0) + 1);
            });
            const weekdays = WRAPPED_WEEKDAYS.map((d, k) => [d, weekdayCounts[k]]);
            const dayNums = [...perDay.keys()].map(wrappedDayNumber).sort((a, b) => a - b);
            let streak = dayNums.length ? 1 : 0, run = 1;
            for (let k = 1; k < dayNums.length; k++) { run = dayNums[k] === dayNums[k - 1] + 1 ? run + 1 : 1; streak = Math.max(streak, run); }
            let bigDay = { date: watches[0] ? watches[0].date : `${year}-01-01`, n: 0 };
            perDay.forEach((n, date) => { if (n > bigDay.n || (n === bigDay.n && date < bigDay.date)) bigDay = { date, n }; });

            // ---------- where: at home vs the big screen ----------
            const theaterIds = [...new Set(watches.filter((w) => w.theater).map((w) => w.id))].filter((id) => ratings.has(id));
            const tbId = theaterIds.sort((a, b) => score(b) - score(a))[0];
            const theaterBest = tbId ? { title: M(tbId).title, year: M(tbId).year || '', score: score(tbId), tier: tierOf(tbId), poster: wrappedPoster(M(tbId)) } : null;
            const theaterByMonth = Array(12).fill(0);
            watches.filter((w) => w.theater).forEach((w) => { theaterByMonth[Number(w.date.slice(5, 7)) - 1]++; });
            const tmMax = Math.max(...theaterByMonth);
            const theaterMonth = tmMax > 0 ? WRAPPED_MONTHS[theaterByMonth.indexOf(tmMax)] : '';

            // ---------- era ----------
            const withYear = ids.filter((id) => M(id).year);
            const decadeCount = new Map();
            withYear.forEach((id) => { const dec = Math.floor(M(id).year / 10) * 10; decadeCount.set(dec, (decadeCount.get(dec) || 0) + 1); });
            const decades = [...decadeCount.entries()].sort((a, b) => a[0] - b[0]).map(([dec, n]) => [`${dec}s`, n]);
            const byYear = withYear.slice().sort((a, b) => M(a).year - M(b).year);
            const endOf = (id) => (id ? { title: M(id).title, year: M(id).year, poster: wrappedPoster(M(id)) } : { title: '', year: year, poster: wrappedPosterFallback('') });
            const oldest = endOf(byYear[0]), newest = endOf(byYear[byYear.length - 1]);
            const MPA_KNOWN = ['G', 'PG', 'PG-13', 'R', 'NC-17'];
            const mpaCount = new Map();
            ids.forEach((id) => { const r = M(id).mpa.toUpperCase(); if (MPA_KNOWN.includes(r)) mpaCount.set(r, (mpaCount.get(r) || 0) + 1); });
            const mpa = [...mpaCount.entries()].sort((a, b) => b[1] - a[1]);

            // ---------- themes (TMDB keywords) ----------
            const kwCount = new Map(), kwScores = new Map();
            ids.forEach((id) => {
                const names = [...new Set((keywordsOf.get(id) || []).map((k) => String(k.name || '').trim().toLowerCase()).filter(Boolean))];
                names.forEach((k) => {
                    if (wrappedIsMetaKeyword(k)) return;
                    kwCount.set(k, (kwCount.get(k) || 0) + 1);
                    if (score(id) != null) { if (!kwScores.has(k)) kwScores.set(k, []); kwScores.get(k).push(score(id)); }
                });
            });
            const themes = [...kwCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([k, n]) => [wrappedKeywordLabel(k), n]);
            let themeFav = null;
            kwScores.forEach((xs, k) => {
                if (xs.length < 3) return;
                const avg = wrappedMean(xs);
                if (!themeFav || avg > themeFav[1]) themeFav = [wrappedKeywordLabel(k), wrappedRound1(avg)];
            });
            if (!themeFav && themes.length) themeFav = [themes[0][0], wrappedRound1(wrappedMean(kwScores.get(themes[0][0].toLowerCase()) || [0]) || 0)];

            // ---------- top + least favorite movies ----------
            const subsOf = (id) => Object.fromEntries(Object.entries(WRAPPED_SUBS).map(([label, key]) => [label, sub(id, key) ?? 0]));
            const subMean = (id) => wrappedMean(Object.values(WRAPPED_SUBS).map((k) => sub(id, k)).filter((v) => v != null)) || 0;
            const ranked = rated.slice().sort((a, b) => score(b) - score(a) || subMean(b) - subMean(a) || M(a).title.localeCompare(M(b).title));
            const topRow = (id) => ({
                title: M(id).title, year: M(id).year || '', director: directorName(id), watched: lastWatch.get(id),
                score: score(id), tier: tierOf(id), subs: subsOf(id), poster: wrappedPoster(M(id)), wall: wrappedPoster(M(id), 'w185'),
            });
            const top10 = ranked.slice(0, 10).map(topRow);
            const least = ranked.slice().reverse().slice(0, 5).map((id) => ({ title: M(id).title, year: M(id).year || '', score: score(id), tier: tierOf(id), poster: wrappedPoster(M(id)) }));
            // the poster wall: small posters of what they watched, with the top 3 always on it
            const wall = [...new Set([...top10.slice(0, 3).map((m) => m.wall), ...ids.map((id) => wrappedPoster(M(id), 'w185'))])].slice(0, 28);

            // ---------- people ----------
            const people = (byMovieMap, withActing) => {
                const acc = new Map();
                ids.forEach((id) => {
                    const seen = new Set();
                    (byMovieMap.get(id) || []).forEach((p) => {
                        const key = p.person_id || p.name;
                        if (!key || seen.has(key)) return;
                        seen.add(key);
                        if (!acc.has(key)) acc.set(key, { name: String(p.name || ''), photo: p.photo || null, ids: [] });
                        acc.get(key).ids.push(id);
                    });
                });
                return [...acc.values()].map((p) => {
                    const r = p.ids.filter((id) => score(id) != null);
                    if (!r.length) return null;
                    const bestId = r.slice().sort((a, b) => score(b) - score(a))[0];
                    const row = {
                        name: p.name, photo: wrappedFace(p), n: p.ids.length,
                        hours: Math.round(p.ids.reduce((a, id) => a + M(id).runtime * (watchesOf.get(id) || 1), 0) / 60),
                        avg: wrappedRound1(wrappedMean(r.map(score))),
                        best: { title: M(bestId).title, score: score(bestId) },
                    };
                    if (withActing) {
                        const act = r.map((id) => sub(id, 'acting')).filter((v) => v != null);
                        row.acting = act.length ? wrappedRound1(wrappedMean(act)) : row.avg;
                    }
                    return row;
                }).filter(Boolean).sort((a, b) => b.n - a.n || b.avg - a.avg || a.name.localeCompare(b.name));
            };
            const directors = people(directorsOf, false).slice(0, 40);
            const actors = people(castOf, true).slice(0, 60);

            // ---------- reviews ----------
            const reviews = rated
                .map((id) => ({ title: M(id).title, text: String((ratings.get(id) || {}).notes || '').trim() }))
                .filter((r) => r.text);
            const wordsTotal = reviews.reduce((a, r) => a + r.text.split(/\s+/).filter(Boolean).length, 0);

            // ---------- how you rate ----------
            const avgOverall = rated.length ? wrappedRound1(wrappedMean(rated.map(score))) : 0;
            const subAvg = {};
            Object.entries(WRAPPED_SUBS).forEach(([label, key]) => {
                const xs = rated.map((id) => sub(id, key)).filter((x) => x != null);
                subAvg[label] = xs.length ? wrappedRound1(wrappedMean(xs)) : 0;
            });
            const subSlope = wrappedSubSlopes(rated.map((id) => ({
                y: score(id),
                xs: Object.values(WRAPPED_SUBS).map((key) => sub(id, key)),
            })));

            // ---------- you vs IMDb ----------
            const diffs = rated.filter((id) => imdbOf.has(id)).map((id) => ({ id, d: score(id) - imdbOf.get(id) }));
            const vsImdb = diffs.length ? wrappedRound1(wrappedMean(diffs.map((x) => x.d))) : null;
            const vsImdbSplit = {
                lower: diffs.filter((x) => x.d < -2).length,
                same: diffs.filter((x) => Math.abs(x.d) <= 2).length,
                higher: diffs.filter((x) => x.d > 2).length,
            };
            const takeRow = (x, kind) => ({ kind, title: M(x.id).title, year: M(x.id).year || '', you: score(x.id), imdb: imdbOf.get(x.id), tier: tierOf(x.id), poster: wrappedPoster(M(x.id)) });
            const up = diffs.slice().sort((a, b) => b.d - a.d)[0], down = diffs.slice().sort((a, b) => a.d - b.d)[0];
            const takes = up && down && up.d > 0 && down.d < 0 ? [takeRow(up, 'up'), takeRow(down, 'down')] : [];

            // ---------- watchlist: the Bucket List + picks for you ----------
            const bucketRows = (raw.bucket || []).filter((b) => b && b.title);
            const bucketTmdb = new Set(bucketRows.map((b) => Number(b.tmdb_id)).filter(Boolean));
            const watchedTmdb = new Set(ids.map((id) => Number(M(id).tmdb_id)).filter(Boolean));
            const oldestAdded = bucketRows[bucketRows.length - 1];
            const picks = (Array.isArray(raw.picks) ? raw.picks : [])
                .filter((c) => c && c.tmdb_id && c.poster_path && !bucketTmdb.has(Number(c.tmdb_id)) && !watchedTmdb.has(Number(c.tmdb_id)))
                .slice(0, 3)
                .map((c) => ({
                    title: String(c.title || ''), year: c.year || c.release_year || '', tmdb_id: Number(c.tmdb_id),
                    match: Number.isFinite(Number(c.taste_score)) ? Math.round(Number(c.taste_score)) : null,
                    poster: WRAPPED_IMG + 'w342' + c.poster_path,
                }));
            const bucket = {
                count: bucketRows.length,
                movies: bucketRows.slice(0, 5).map((b) => ({ title: b.title, year: b.year || '', poster: wrappedPoster(b) })),
                picks,
                longest: oldestAdded ? { title: oldestAdded.title, added: String(oldestAdded.added || '').slice(0, 10) } : null,
            };

            // ---------- habits (the personality page reads these) ----------
            const seen = new Set(Object.keys(raw.earlier || {}).filter((k) => Number(raw.earlier[k]) > 0));
            let rewatches = 0;
            watches.forEach((w) => { if (seen.has(w.id)) rewatches++; seen.add(w.id); });
            const mostId = ids.slice().sort((a, b) => (watchesOf.get(b) || 0) - (watchesOf.get(a) || 0))[0];
            const longestId = ids.slice().sort((a, b) => M(b).runtime - M(a).runtime)[0];
            const habits = {
                rewatchPct: watches.length ? Math.round(rewatches / watches.length * 100) : 0,
                mostRewatched: mostId && watchesOf.get(mostId) > 1 ? { title: M(mostId).title, times: watchesOf.get(mostId) } : { title: '', times: 0 },
                newReleases: ids.filter((id) => (M(id).year || 0) >= year - 1).length,
                bigDays: [...perDay.values()].filter((n) => n >= 3).length,
                longest: longestId ? { title: M(longestId).title, runtime: M(longestId).runtime } : { title: '', runtime: 0 },
                over3h: ids.filter((id) => M(id).runtime > 180).length,
                recsSent: Number(raw.recs_sent) || 0,
                recsWatched: Number(raw.recs_watched) || 0,
                theaterMonth,
                theaterMonthN: tmMax > 0 ? tmMax : 0,
            };

            return {
                year,
                ratedCount: rated.length,
                movies: ids.length,
                watches: watches.length,
                minutes,
                hours: Math.round(minutes / 60),
                days: Math.round(minutes / 1440),
                first,
                genres,
                explored,
                genreAvg,
                months,
                weekdays,
                streak,
                bigDay,
                theater,
                home: watches.length - theater,
                theaterBest,
                decades,
                oldest,
                newest,
                mpa,
                themes,
                themeFav,
                least,
                top: top10.slice(0, 5),
                top10rest: top10.slice(5, 10),
                wall,
                directors,
                actors,
                reviews,
                wordsTotal,
                bucket,
                habits,
                avgOverall,
                subAvg,
                subSlope,
                vsImdb,
                vsImdbSplit,
                takes,
            };
        }
