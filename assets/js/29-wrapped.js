        // ============================================================================
        // Wrapped — the story player and how people get to it.
        //
        // wrappedPlayer(DATA, host, hooks) is the prototype's player, ported as-is: the
        // same page renderers + GSAP timelines, fed real numbers by buildWrappedData()
        // (28-wrapped-data.js) instead of sample data. It deliberately keeps its many
        // short helper names (mask, shake, $, $$, show, next…) PRIVATE inside one function
        // so they can't clash with the app's globals — the only globals this file adds are
        // the wrapped*-prefixed ones below the player (openWrapped / closeWrapped / the
        // Home banner + More menu entry points). Every style is scoped under
        // .wrapped-overlay in assets/css/wrapped.css for the same reason.
        //
        // The story opens in a body-level full-screen layer (#wrapped-overlay), above the
        // whole app. Back (OS back / swipe) and the X both close it.
        // ============================================================================

        function wrappedStageMarkup(year) {
            return `<div class="stage" id="wr-stage" tabindex="0" role="region" aria-label="${year} Wrapped story">
  <div id="wr-deck"></div>
  <div id="wr-iris-ring"></div>
  <div class="vignette"></div>
  <canvas id="wr-grain"></canvas>
  <div id="wr-flash"></div>
  <div class="chrome" id="wr-chrome"></div>
  <div class="nudge" id="wr-nudge" aria-hidden="true"><span class="nudge-hand"><i class="nudge-ring"></i><svg viewBox="4 4 17 20"><path d="M18.84 15.87l-4.54-2.26c-.17-.07-.35-.11-.54-.11H13v-6c0-.83-.67-1.5-1.5-1.5S10 6.67 10 7.5v10.74l-3.43-.72c-.08-.01-.15-.03-.24-.03-.31 0-.59.13-.79.33l-.79.8 4.94 4.94c.27.27.65.44 1.06.44h6.79c.75 0 1.33-.55 1.44-1.28l.75-5.27c.01-.07.02-.14.02-.2 0-.62-.38-1.16-.91-1.38z"/></svg></span><span id="wr-nudge-txt">Tap to continue</span></div>
  <button type="button" class="ui mute-btn" id="wr-mute-btn" aria-pressed="false" aria-label="Mute"></button>
  <button type="button" class="ui close-btn" id="wr-close-btn" aria-label="Close Wrapped"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
  <div class="ui t10-panel" id="wr-t10" role="dialog" aria-labelledby="wr-t10-title">
    <div class="t10-head"><span id="wr-t10-title">Top 10</span><button type="button" class="t10-close" id="wr-t10-close">Close</button></div>
    <ol class="t10-list" id="wr-t10-list"></ol>
  </div>
</div>`;
        }

        function wrappedPlayer(DATA, host, hooks) {
          // everything the player hooks up outside its own markup, so closing can undo it
          let wrDead = false;
          const wrListeners = [], wrTickers = [];
          const wrListen = (target, ev, fn, opt) => { target.addEventListener(ev, fn, opt); wrListeners.push([target, ev, fn, opt]); };
          const wrTicker = (fn) => { gsap.ticker.add(fn); wrTickers.push(fn); };
          // sound: the audio session openWrapped made on the opening tap (null = no sound on this device)
          const wrAudio = (hooks && hooks.audio) || null;
          // a sound effect for a page (called from its timeline, so it lands with the animation); the page
          // keeps the handle, so leaving the page cuts a long sound off
          const wrSfx = (owner, name, opts) => {
            if (!wrAudio || !owner || owner.dead) return;
            const h = wrAudio.sfx(name, opts);
            if (h) (owner.sounds || (owner.sounds = [])).push(h);
          };


          // #6-#10 for the Top 10 sheet on the top 5 summary (made up)
          const TOP10_REST = DATA.top10rest || []; // ranks 6-10 (the Top 10 sheet + awards)
          const ALL_GENRES = ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Mystery', 'Romance', 'Science Fiction', 'TV Movie', 'Thriller', 'War', 'Western'];
          const WALL = DATA.wall && DATA.wall.length ? DATA.wall : DATA.top.map((m) => m.wall); // small posters of what they watched


          const B = 0.6; // one beat at 100 BPM: the big hits land on this grid
          const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
          const DISPLAY = '"Anton", Impact, "Arial Narrow", sans-serif';
          const CENTER = { x: 50, y: 50 };
          const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          const r = gsap.utils.random;

          const stage = document.getElementById('wr-stage');
          const deck = document.getElementById('wr-deck');
          const flash = document.getElementById('wr-flash');
          const ring = document.getElementById('wr-iris-ring');
          const $ = (root, s) => root.querySelector(s);
          const $$ = (root, s) => [...root.querySelectorAll(s)];
          const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
          const mask = (text, cls = '') => `<span class="m"><span class="mi ${cls}">${text}</span></span>`;
          const noun = (n, one, many = one + 's') => (Number(n) === 1 ? one : many); // "1 movie", "2 movies" (a light year has lots of 1s)
          const fmtDate = (iso) => { const [, mo, dd] = iso.split('-'); return `${MONTHS[+mo - 1]} ${+dd}`; };
          const fmtRuntime = (min) => (min < 60 ? `${min}m` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`); // "2h", not "2h 0m"
          const joinDot = (...parts) => parts.filter((p) => p !== '' && p != null).join(' · '); // a missing year or director leaves no stray "·"
          const endDot = (s) => (/[.!?…]$/.test(s) ? s : s + '.'); // "tick, tick... BOOM!" doesn't get a second full stop
          const spread = (vals) => (vals.length ? Math.max(...vals) - Math.min(...vals) : 0);
          const standout = (subs) => Object.entries(subs).reduce((best, [label, score]) => (!best || score > best.score ? { label, score } : best), null);

          // ---------- helpers ----------
          function emWidth(text, family) {
            const s = document.createElement('span');
            s.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:400 100px/1 ${family};`;
            s.textContent = text;
            stage.appendChild(s);
            const w = s.getBoundingClientRect().width / 100;
            s.remove();
            return w;
          }

          const WIDE = '"Archivo", "Helvetica Neue", Arial, sans-serif';
          function textWidth(text, font) {
            const s = document.createElement('span');
            s.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${font};`;
            s.textContent = text;
            stage.appendChild(s);
            const w = s.getBoundingClientRect().width;
            s.remove();
            return w;
          }

          // summary pages get a small Top 10 button in the corner; it fades in once the page has landed
          const LIST_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>';
          const top10Btn = () => `<button type="button" class="ui t10-btn" data-top10 aria-haspopup="dialog">${LIST_ICON}Top 10</button>`;
          function showTop10Button(ctx, at, def) {
            const btn = $(ctx.el, '.t10-btn');
            // every page already shows its top 5, so a list of 5 or fewer would just repeat the page: no button
            if (def.rows.length <= 5) { if (btn) btn.remove(); return; }
            ctx.top10 = def;
            ctx.tl.fromTo(btn, { opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(2)', immediateRender: false }, at);
            ctx.tl.set(btn, { pointerEvents: 'auto' }, at);
          }

          function splitChars(el) {
            const text = el.textContent;
            el.textContent = '';
            el.setAttribute('aria-label', text);
            return [...text].map((ch) => {
              const s = document.createElement('span');
              s.className = 'ch';
              s.setAttribute('aria-hidden', 'true');
              s.textContent = ch === ' ' ? ' ' : ch;
              el.appendChild(s);
              return s;
            });
          }

          function shake(target, amt, dur) {
            const t = gsap.timeline();
            if (REDUCE) return t;
            const px = stage.clientWidth * 0.01 * amt;
            for (let k = 0; k < 6; k++) {
              t.to(target, { x: r(-px, px), y: r(-px, px), rotation: r(-0.5, 0.5) * amt, duration: dur / 7, ease: 'none' });
            }
            return t.to(target, { x: 0, y: 0, rotation: 0, duration: dur / 7, ease: 'power2.out' });
          }

          function countTo(el, n, dur, suffix = '', from = 0) {
            const o = { v: from };
            return gsap.to(o, { v: n, duration: dur, ease: 'power2.out', onUpdate: () => { el.textContent = Math.round(o.v).toLocaleString('en-US') + suffix; } });
          }

          // for averages, which keep one decimal (a single movie's score never does)
          function countDec(el, n, dur) {
            const o = { v: 0 };
            return gsap.to(o, { v: n, duration: dur, ease: 'power2.out', onUpdate: () => { el.textContent = o.v.toFixed(1); } });
          }

          const bitsHtml = (n) => `<div class="bits">${Array.from({ length: n }, (_, k) => `<span class="bit" style="color:${['var(--pop)', 'var(--hot)', 'var(--paper)'][k % 3]}"><i></i></span>`).join('')}</div>`;

          function burstBits(tl, bits, at) {
            const W = stage.clientWidth;
            bits.forEach((b) => {
              const a = r(0, Math.PI * 2), dist = W * r(0.3, 0.55), life = r(0.85, 1.25);
              tl.fromTo(b, { x: 0, y: 0, opacity: 1 }, { x: Math.cos(a) * dist, y: Math.sin(a) * dist, duration: life, ease: 'expo.out', immediateRender: false }, at);
              tl.fromTo(b.firstElementChild, { y: 0, rotation: 0, scale: r(0.7, 1.2) }, { y: W * 0.3, rotation: r(-480, 480), duration: life + 0.3, ease: 'power2.in', immediateRender: false }, at);
              tl.to(b, { opacity: 0, duration: 0.35 }, at + life - 0.15);
            });
          }

          function buildBulbs(box) {
            const W = stage.clientWidth, H = stage.clientHeight;
            const inset = W * 0.035, top = W * 0.075, gap = W * 0.05;
            const pts = [];
            const edge = (x1, y1, x2, y2) => {
              const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / gap));
              for (let k = 0; k < n; k++) pts.push([x1 + (x2 - x1) * k / n, y1 + (y2 - y1) * k / n]);
            };
            edge(inset, top, W - inset, top);
            edge(W - inset, top, W - inset, H - inset);
            edge(W - inset, H - inset, inset, H - inset);
            edge(inset, H - inset, inset, top);
            box.innerHTML = pts.map(([x, y]) => `<span class="bulb" style="left:${x}px;top:${y}px"><i></i></span>`).join('');
            return $$(box, '.bulb i');
          }

          // ---------- slide 1: intro ----------
          const LOGO = `
            <svg viewBox="0 0 512 512" aria-hidden="true">
              <defs><linearGradient id="lg-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14b8a6"/><stop offset="1" stop-color="#0d9488"/></linearGradient></defs>
              <rect class="lg-bg" width="512" height="512" rx="112" fill="url(#lg-grad)"/>
              <circle class="lg-halo" cx="256" cy="256" r="150" fill="#ffffff" fill-opacity="0.14"/>
              <circle class="lg-disc" cx="256" cy="256" r="122" fill="#ffffff"/>
              <path class="lg-play" d="M226 196 L226 316 L324 256 Z" fill="#0d9488"/>
            </svg>`;

          function renderIntro(d) {
            const y = String(d.year);
            return `
              <div class="shake">
                <div class="beam"></div>
                <div class="hotbg"></div>
                <div class="blob blob-v"></div>
                <div class="blob blob-y"></div>
                <div class="content">
                  <div class="brand">
                    <div class="logo"><img class="lg-mark" src="assets/wrapped/logo-mark.png" alt=""><img class="lg-word" src="assets/wrapped/logo-word.png" alt="CinemaTracker"></div>
                    <div class="label">presents</div>
                  </div>
                  <div class="title">
                    <div class="xl">${mask('Your')}</div>
                    <div class="year">
                      <span class="echo" aria-hidden="true">${y}</span><span class="echo" aria-hidden="true">${y}</span><span class="echo" aria-hidden="true">${y}</span>
                      <span class="solid">${y}</span>
                    </div>
                    <div class="xl">${mask('in film')}</div>
                  </div>
                  <div class="clapper">
                    <div class="sticks">
                      <div class="stick top"></div><div class="stick bottom"></div>
                      <div class="burst"><i></i><i></i><i></i><i></i><i></i></div>
                    </div>
                    <div class="slate">
                      <div class="ready" data-fit="1">${mask('Ready?')}</div>
                      <div class="roll"><span class="ripple"></span><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1 L9 5 L2 9 Z"/></svg><b>Roll it</b></div>
                      <div class="slate-meta">Scene ${y} · Take 01 · Director: You</div>
                    </div>
                  </div>
                </div>
                <div class="bulbs"></div>
              </div>`;
          }

          // runs before the page is fitted to the screen, so the fit sees the real sizes
          function fitIntro(el) {
            const year = $(el, '.year');
            year.style.fontSize = Math.min($(el, '.title').clientWidth / emWidth(String(DATA.year), DISPLAY) * 0.98, stage.clientHeight * 0.22 / 0.86) + 'px';
            // the clapper's top stick is hinged at its bottom-left and rests open, wobbling up to 27°; on a short
            // phone it swung up through "in film". Push the clapper down until the open stick clears the words.
            const clapper = $(el, '.clapper'), stick = $(el, '.stick.top'), line = $$(el, '.title .xl').pop();
            const tan = Math.tan(27 * Math.PI / 180), cos = Math.cos(27 * Math.PI / 180);
            const range = document.createRange();
            range.selectNodeContents(line);
            let add = 0;
            for (let round = 0; round < 10; round++) {
              const c = clapper.getBoundingClientRect(), t = range.getBoundingClientRect(), k = c.width / clapper.offsetWidth || 1;
              const sh = stick.offsetHeight * k;
              const stickTop = c.top + sh - (t.right - c.left) * tan - sh / cos; // the stick's upper edge, under the end of the words
              const short = (t.bottom + stage.clientWidth * 0.02 * k - stickTop) / k;
              if (short <= 0.5) break;
              add += short;
              clapper.style.marginTop = `calc(3cqw + ${add.toFixed(1)}px)`;
            }
          }

          function buildIntro(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth, H = stage.clientHeight;
            const year = q('.year');
            const fs = parseFloat(year.style.fontSize); // set by fitIntro

            const logo = q('.logo'), lgMark = q('.lg-mark'), lgWord = q('.lg-word');
            const beam = q('.beam'), hotbg = q('.hotbg');
            const digits = splitChars(q('.year .solid'));
            const echoes = qa('.echo');
            const label = splitChars(q('.label'));
            const words = qa('.title .mi');
            const ready = q('.ready .mi'), rollBtn = q('.roll'), ripple = q('.ripple'), slateMeta = q('.slate-meta');
            const blobV = q('.blob-v'), blobY = q('.blob-y');
            const clapper = q('.clapper'), stickTop = q('.stick.top'), burst = qa('.burst i');
            const shakeEl = q('.shake');
            const glows = buildBulbs(q('.bulbs'));

            // the logo starts big in the middle of a dark room, then takes its seat top-left
            const sr = stage.getBoundingClientRect(), lr = logo.getBoundingClientRect();
            const cx = W / 2, cy = H * 0.44;
            gsap.set(logo, { x: cx - (lr.left - sr.left + lr.width / 2), y: cy - (lr.top - sr.top + lr.height / 2), scale: 2.6 });
            gsap.set(lgMark, { x: -W * 0.5, opacity: 0 });
            gsap.set(lgWord, { opacity: 0, y: W * 0.02 });
            gsap.set(hotbg, { left: cx, top: cy, xPercent: -50, yPercent: -50 });
            gsap.set(digits, { yPercent: -150, rotation: () => r(-35, 35), opacity: 0 });
            gsap.set(echoes, { opacity: 0, y: 0 });
            gsap.set(label, { opacity: 0, yPercent: 90 });
            gsap.set([...words, ready], { yPercent: 115 });
            gsap.set([blobV, blobY], { scale: 0 });
            gsap.set(clapper, { yPercent: 140 });
            gsap.set(stickTop, { rotation: -22 });
            gsap.set(burst, { rotation: (k) => [-78, -52, -28, -4, 20][k], scaleX: 0 });
            gsap.set(rollBtn, { scale: 0 });
            gsap.set(slateMeta, { opacity: 0 });

            // projector light flickers on, the logo assembles under it
            tl.to(beam, { opacity: 0.8, duration: 1, ease: 'power2.out' }, 0);
            tl.call(() => wrSfx(ctx, 'projector', { dur: 2.7 }), null, 0.05);
            tl.call(() => ctx.loops.push(gsap.to(beam, { opacity: 'random(0.6, 0.85)', duration: 0.08, repeat: -1, repeatRefresh: true, ease: 'none' })), null, 1);
            // the film strips race in from the left (the logo's own speed lines), then the name settles under them
            tl.to(lgMark, { x: 0, opacity: 1, duration: 1.1, ease: 'expo.out' }, 0.35);
            tl.to(lgWord, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out' }, 1.15);
            tl.to(logo, { scale: 2.8, duration: 0.15, ease: 'power2.out' }, 1.9);
            tl.to(logo, { scale: 2.6, duration: 0.45, ease: 'power2.out' }, 2.05);

            // color floods out from the logo while it moves into place
            const WIPE = 2.6;
            tl.call(() => ctx.loops.forEach((t) => t.kill()), null, WIPE);
            tl.to(beam, { opacity: 0, duration: 0.6 }, WIPE);
            tl.to(hotbg, { width: Math.hypot(W, H) * 2.2, height: Math.hypot(W, H) * 2.2, duration: 1.2, ease: 'expo.inOut' }, WIPE);
            tl.to(logo, { x: 0, y: 0, scale: 1, duration: 1.1, ease: 'expo.inOut' }, WIPE + 0.1);
            tl.to(blobV, { scale: 1, duration: 1.3, ease: 'elastic.out(1, 0.55)' }, WIPE + 0.8);
            tl.fromTo(blobY, { rotation: -140 }, { scale: 1, rotation: 0, duration: 1.1, ease: 'back.out(1.8)', immediateRender: false }, WIPE + 0.95);
            tl.to(label, { opacity: 1, yPercent: 0, duration: 0.5, ease: 'power3.out', stagger: 0.025 }, WIPE + 1);

            // title
            const TT = WIPE + 1.5;
            tl.to(words[0], { yPercent: 0, duration: 0.8, ease: 'expo.out' }, TT);
            tl.to(digits, { yPercent: 0, rotation: 0, opacity: 1, duration: 0.9, ease: 'back.out(2)', stagger: 0.09 }, TT + 0.35);
            tl.to(echoes, { opacity: (k) => [0.9, 0.55, 0.25][k], y: (k) => fs * 0.17 * (k + 1), duration: 1.1, ease: 'expo.out', stagger: 0.09 }, TT + 0.95);
            tl.to(words[1], { yPercent: 0, duration: 0.8, ease: 'expo.out' }, TT + 1.35);

            // the slate arrives and asks the question; the marquee lights up around it
            const RD = TT + 2.2;
            tl.to(clapper, { yPercent: 0, duration: 0.9, ease: 'back.out(1.2)' }, RD);
            tl.to(ready, { yPercent: 0, duration: 0.8, ease: 'expo.out' }, RD + 0.6);
            tl.to(rollBtn, { scale: 1, duration: 0.6, ease: 'back.out(2.4)' }, RD + 0.95);
            tl.to(slateMeta, { opacity: 1, duration: 0.6 }, RD + 1.1);
            tl.to(glows, { opacity: 1, duration: 0.06, stagger: { each: Math.min(0.8, glows.length * 0.009) / glows.length } }, RD + 0.95);
            [B, B + 0.14, B + 0.28, B + 0.42].forEach((t, k) => tl.set(glows, { opacity: k % 2 ? 1 : 0.12 }, RD + 0.95 + t));
            tl.call(() => {
              let phase = 0;
              ctx.wobble = gsap.to(stickTop, { rotation: -27, duration: 1.4 * B, yoyo: true, repeat: -1, ease: 'sine.inOut' });
              ctx.loops.push(
                ctx.wobble,
                gsap.to({}, {
                  duration: 0.14, repeat: -1,
                  onRepeat: () => {
                    phase = (phase + 1) % 3;
                    glows.forEach((g, k) => { g.style.opacity = (k + phase) % 3 === 0 ? 1 : 0.14; });
                  },
                }),
                gsap.fromTo(ripple, { scale: 1, opacity: 0.7 }, { scale: 1.45, opacity: 0, duration: 1.4, ease: 'power2.out', repeat: -1, repeatDelay: 0.4 }),
                gsap.to(blobV, { borderRadius: '42% 58% 63% 37% / 41% 44% 56% 59%', rotation: 30, duration: 2.6 * B, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
                gsap.to(blobY, { rotation: '+=360', duration: 18, repeat: -1, ease: 'none' }),
                gsap.to(echoes, { y: (k) => fs * 0.17 * (k + 1) + fs * 0.025, duration: 1.4 * B, ease: 'sine.inOut', stagger: { each: 0.12, repeat: -1, yoyo: true } }),
                gsap.to(logo, { y: -W * 0.008, rotation: -3, duration: 2 * B, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
              );
            }, null, RD + 2.2);

            // waits here. First tap mid-intro jumps to the end; a tap at the slate claps and rolls.
            ctx.tap = (origin) => {
              if (ctx.rolled) return;
              if (tl.progress() < 1) { tl.progress(1, false); return; }
              ctx.rolled = true;
              if (ctx.wobble) ctx.wobble.kill();
              const roll = gsap.timeline();
              ctx.loops.push(roll);
              roll.to(stickTop, { rotation: -36, duration: 0.16, ease: 'power2.out' });
              roll.to(stickTop, { rotation: 0, duration: 0.11, ease: 'power4.in' });
              const at = 0.27;
              roll.add(shake(shakeEl, 1.7, 0.4), at);
              roll.call(() => wrSfx(ctx, 'clap'), null, at - 0.02);
              if (!REDUCE) roll.fromTo(flash, { opacity: 0.4 }, { opacity: 0, duration: 0.4, immediateRender: false }, at);
              roll.fromTo(burst, { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.22, ease: 'expo.out', stagger: 0.015, immediateRender: false }, at);
              roll.to(burst, { opacity: 0, duration: 0.3 }, at + 0.2);
              roll.fromTo(rollBtn, { scale: 0.86 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)', immediateRender: false }, at);
              roll.call(() => { next(origin); }, null, at + 0.35);
            };
          }

          // ---------- icons + art shared by the newer pages ----------
          const ICONS = {
            orbit: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="sun" cx="12" cy="12" r="3.3"/><circle cx="12" cy="12" r="8.8" stroke-dasharray="1.6 2.2"/><g class="earth"><circle cx="20.8" cy="12" r="2"/></g></svg>',
            car: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>',
            ship: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 21c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0 3-1 4.5 0"/><path d="M4 18 3 13h18l-2 5"/><path d="M6 13V9h12v4"/><path d="M10 9V5h4v4"/></svg>',
            hourglass: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 22h14M5 2h14"/><path d="M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22"/><path d="M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2"/></svg>',
            couch: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v4H2Z"/><path d="M5 17v2M19 17v2"/></svg>',
            ticket: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2M13 17v2M13 11v2"/></svg>',
          };
          const CLOCK_SVG = `<svg class="clk" viewBox="0 0 100 100" aria-hidden="true"><circle class="clk-face" cx="50" cy="50" r="46"/>${Array.from({ length: 12 }, (_, i) => {
            const a = i * Math.PI / 6;
            return `<line class="clk-tick" x1="${(50 + Math.sin(a) * 38).toFixed(1)}" y1="${(50 - Math.cos(a) * 38).toFixed(1)}" x2="${(50 + Math.sin(a) * 43).toFixed(1)}" y2="${(50 - Math.cos(a) * 43).toFixed(1)}"/>`;
          }).join('')}<line class="clk-h" x1="50" y1="50" x2="50" y2="29"/><line class="clk-m" x1="50" y1="50" x2="50" y2="15"/><circle class="clk-c" cx="50" cy="50" r="3.4"/></svg>`;
          const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
          const DAY_NAMES = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };
          function fitText(el, text, family, maxPx, maxW) {
            const w = textWidth(text, `400 100px ${family}`) / 100;
            el.style.fontSize = Math.min(maxPx, maxW / w) + 'px';
          }

          // Keep text inside its box. Anything marked data-fit="N" (N = the most lines it may use), plus every headline and
          // prep-page line, shrinks a step at a time until it fits: no clipped words, no "Cinematog…", however long a title is.
          function autoFit(root) {
            const groups = new Map();
            // Counters show "0" until they count up, which happens AFTER this; measure with their final numbers in place,
            // or a name beside "83.0" gets fitted next to "0.0" and is clipped once the number grows.
            const counters = $$(root, '[data-n], [data-v]').filter((e) => !e.children.length && /^0(\.0)?%?$/.test(e.textContent.trim())).map((e) => {
              const was = e.textContent;
              e.textContent = (e.dataset.n != null ? Number(e.dataset.n).toLocaleString('en-US') : Number(e.dataset.v).toFixed(1)) + (was.trim().endsWith('%') ? '%' : '');
              return [e, was];
            });
            const LONG_WORD = /\S{16,}/; // a word no box was designed for (a 40-letter title)
            $$(root, '[data-fit], .headline, .st .say').forEach((e) => {
              let lines = +e.dataset.fit || 0;
              let fs = parseFloat(getComputedStyle(e).fontSize);
              const fs0 = fs;
              const floor = fs * 0.5;
              const lh = () => { const v = parseFloat(getComputedStyle(e).lineHeight); return Number.isFinite(v) ? v : fs * 1.2; };
              // one-line items only need to fit their width (an icon next to the text can make the box taller than one line,
              // which used to shrink every award label to nothing); multi-line items must also fit their line count.
              // "Wider than its parent" counts too: a box that sizes itself to one very long word overflows without
              // ever overflowing itself.
              const wide = () => !!e.parentElement && e.offsetWidth > e.parentElement.clientWidth + 1;
              const over = () => e.scrollWidth > e.clientWidth + 1 || wide() || (lines > 1 && e.scrollHeight > lh() * lines + 2);
              const fit = () => { for (let i = 0; i < 24 && over() && fs > floor; i++) { fs *= 0.94; e.style.fontSize = `${fs}px`; } };
              fit();
              // data-fit-wrap="N": a one-line label that still doesn't fit at its smallest size may go onto N lines instead
              if (e.dataset.fitWrap && e.scrollWidth > e.clientWidth + 1) {
                lines = +e.dataset.fitWrap;
                Object.assign(e.style, { whiteSpace: 'normal', lineHeight: '1.15' });
                fs = fs0 * 0.72; e.style.fontSize = `${fs}px`;
                fit();
              }
              // a one-line box with an ellipsis cuts its text at ANY overflow, and the check above allows a pixel of it
              // (scrollWidth rounds), which turned "Wednesday" into "Wednesd…": take one more small step off anything we shrank
              if (lines <= 1 && fs < fs0 && fs > floor && getComputedStyle(e).textOverflow === 'ellipsis') { fs *= 0.97; e.style.fontSize = `${fs}px`; }
              // last resort, only after shrinking as far as it goes: a word too long to fit even then breaks mid-word
              if ((e.scrollWidth > e.clientWidth + 1 || wide()) && LONG_WORD.test(e.textContent)) { e.style.overflowWrap = 'anywhere'; fit(); }
              if (e.dataset.fitGroup) groups.set(e.dataset.fitGroup, [...(groups.get(e.dataset.fitGroup) || []), [e, fs]]);
            });
            // items in the same group (the six award categories, the rows of one list) all take the smallest size, so they match
            groups.forEach((list) => { const min = Math.min(...list.map(([, fs]) => fs)); list.forEach(([e]) => { e.style.fontSize = `${min}px`; }); });
            // the same last resort for a line of running text that carries a title (its reveal mask sizes itself to the longest word)
            $$(root, '.content .m').forEach((m) => {
              if (LONG_WORD.test(m.textContent) && m.parentElement && m.offsetWidth > m.parentElement.clientWidth + 1) m.style.overflowWrap = 'anywhere';
            });
            counters.forEach(([e, was]) => { e.textContent = was; });
          }

          // Last line of defence: if a page's content still runs past the bottom of the screen, shrink the whole block to fit.
          // How far anything inside the page is squeezed past its box. A list set to flex:1 + min-height:0 shrinks
          // to whatever room is left and its rows then spill out over the text above and below it (centred lists
          // spill BOTH ways, which scrollHeight can't see), so every flex/grid box is checked against its children.
          // Layout positions (offsetTop) are used, not on-screen boxes, so a rotated sticker never reads as overflow.
          function pageSpill(c) {
            const topIn = (n) => { let y = 0; while (n && n !== c) { y += n.offsetTop; n = n.offsetParent; } return n === c ? y : null; };
            let worst = 0;
            [c, ...c.querySelectorAll('*')].forEach((el) => {
              const cs = getComputedStyle(el);
              if (!/flex|grid/.test(cs.display) || cs.overflowY !== 'visible' || !el.children.length) return;
              const y0 = el === c ? 0 : topIn(el);
              if (y0 == null) return;
              const from = y0 + el.clientTop + parseFloat(cs.paddingTop);
              const to = y0 + el.offsetHeight - parseFloat(cs.borderBottomWidth) - parseFloat(cs.paddingBottom);
              let lo = Infinity, hi = -Infinity;
              for (const k of el.children) {
                const ks = getComputedStyle(k);
                if (ks.display === 'none' || ks.position === 'absolute' || ks.position === 'fixed') continue;
                const ky = topIn(k);
                if (ky == null) continue;
                lo = Math.min(lo, ky - parseFloat(ks.marginTop));
                hi = Math.max(hi, ky + k.offsetHeight + parseFloat(ks.marginBottom));
              }
              if (hi < lo) return;
              worst = Math.max(worst, Math.max(0, from - lo) + Math.max(0, hi - to));
            });
            return worst;
          }

          function fitPage(root) {
            const c = $(root, '.content');
            if (!c) return;
            const H = c.clientHeight;
            let h = H;
            // give the page as much extra height as its squeezed parts need (a few rounds, since growing one
            // squeezed list frees room for its neighbours too) ...
            for (let round = 0; round < 8; round++) {
              const spill = pageSpill(c);
              if (spill <= 2 || h > H * 2.2) break;
              h = Math.ceil(h + spill);
              c.style.bottom = 'auto';
              c.style.height = h + 'px';
            }
            if (c.scrollHeight > h + 1) { h = c.scrollHeight; c.style.bottom = 'auto'; c.style.height = h + 'px'; }
            if (h <= H + 1) { c.style.bottom = ''; c.style.height = ''; return; }
            // ... then shrink it back to the real screen, toward the top of the content (not up under the buttons),
            // keeping the full bottom margin so nothing slides into a page's bottom border
            const cs = getComputedStyle(c), pt = parseFloat(cs.paddingTop), pb = parseFloat(cs.paddingBottom);
            c.style.transformOrigin = `50% ${pt}px`;
            c.style.transform = `scale(${((H - pt - pb) / (h - pt - pb)).toFixed(4)})`;
          }

          // ---------- fun time conversions (straight after the hours page, no prep page) ----------
          // every figure is worked out from DATA.minutes, so real data drops straight in
          const CONVERSIONS = [
            { icon: 'orbit', calc: (m) => Math.round(m / 60 * 66616), line: 'miles Earth traveled around the Sun' }, // Earth's orbit: 29.8 km/s ≈ 66,616 mph
            { icon: 'car', calc: (m) => m / (41 * 60), line: 'road trips from LA to New York. No bathroom breaks.' }, // ~41 h of driving
            { icon: 'ship', calc: (m) => m / 160, line: 'times the Titanic could have sunk. Too soon?' }, // it took 2 h 40 m to go down
            { icon: 'hourglass', calc: (m) => m / 60 * 7, line: "years would've passed on Earth if you'd watched from Miller's planet" }, // Interstellar: 1 hour there = 7 years here
          ];

          // small results keep one decimal; big ones are whole numbers
          function convNum(v) {
            const dec = v < 10 && Math.round(v * 10) % 10 !== 0;
            const n = dec ? Math.round(v * 10) / 10 : Math.floor(v);
            return `<div class="cnum" data-n="${n}"${dec ? ' data-dec="1"' : ''}>0</div>`;
          }

          function renderConversions(d) {
            const colors = ['var(--hot)', 'var(--deep)', 'var(--ink)', 'color-mix(in srgb, var(--hot) 50%, var(--deep))'];
            return `
              <div class="shake">
                <div class="content">
                  <div class="headline"><div>${mask('In those')}</div><div>${mask(`<span class="hx">${d.hours.toLocaleString('en-US')} ${noun(d.hours, 'hour')}…</span>`)}</div></div>
                  <div class="convs">${CONVERSIONS.map((c, k) => `
                    <div class="conv c-${c.icon}" style="--c:${colors[k % colors.length]}">
                      <div class="cicon">${ICONS[c.icon] || ''}</div>
                      <div>${convNum(c.calc(d.minutes))}<div class="cline">${esc(c.line)}</div></div>
                    </div>`).join('')}</div>
                </div>
              </div>`;
          }

          function buildConversions(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), convs = qa('.conv'), nums = qa('.cnum'), icons = qa('.cicon svg');
            const earth = q('.c-orbit .earth'), car = q('.c-car svg'), ship = q('.c-ship svg'), glass = q('.c-hourglass svg');
            // size each number for its final value, so a 19,245,362 never runs off its card
            nums.forEach((n) => fitText(n, n.dataset.dec ? (+n.dataset.n).toFixed(1) : (+n.dataset.n).toLocaleString('en-US'), DISPLAY, W * 0.11, n.parentElement.clientWidth));
            gsap.set(head, { yPercent: 115 });
            gsap.set(convs, { x: W * 0.9, rotation: 6, opacity: 0 });
            gsap.set(icons, { scale: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.12 }, 0.3);
            const STEP = 1.0;
            convs.forEach((c, k) => {
              const t = 1.2 + k * STEP, icon = icons[k];
              tl.to(c, { x: 0, rotation: k % 2 ? 1.2 : -1.2, opacity: 1, duration: 0.8, ease: 'back.out(1.4)' }, t);
              if (icon === car) tl.fromTo(car, { scale: 1, x: -W * 0.08, opacity: 0 }, { x: 0, opacity: 1, duration: 0.8, ease: 'expo.out', immediateRender: false }, t + 0.3); // it drives in
              else tl.fromTo(icon, { scale: 0, rotation: -40 }, { scale: 1, rotation: 0, duration: 0.7, ease: 'back.out(2.4)', immediateRender: false }, t + 0.3);
              tl.add(nums[k].dataset.dec ? countDec(nums[k], +nums[k].dataset.n, 1.1) : countTo(nums[k], +nums[k].dataset.n, 1.1), t + 0.35);
            });

            // small idle touches: the Earth circles the Sun, the car idles, the ship rocks, the hourglass flips
            tl.call(() => {
              ctx.loops.push(
                earth && gsap.to(earth, { rotation: 360, svgOrigin: '12 12', duration: 6, repeat: -1, ease: 'none' }),
                car && gsap.to(car, { y: -W * 0.005, duration: 0.3, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
                ship && gsap.to(ship, { keyframes: { rotation: [0, 6, 0, -6, 0] }, duration: 3.2, repeat: -1, ease: 'none' }),
                glass && gsap.timeline({ repeat: -1, repeatDelay: 1.8 }).to(glass, { rotation: '+=180', duration: 0.7, ease: 'power2.inOut' }),
              );
            }, null, 1.2 + convs.length * STEP + 0.6);
          }

          // ---------- when you watched: busiest month + movie night ----------
          function renderWhen(d) {
            const max = Math.max(...d.months), peak = d.months.indexOf(max);
            const avg = Math.round(d.months.reduce((a, n) => a + n, 0) / 12);
            const wmax = Math.max(...d.weekdays.map(([, n]) => n));
            const top = d.weekdays.find(([, n]) => n === wmax)[0];
            return `
              <div class="shake">
                <div class="content">
                  <div class="headline">${mask('Your busiest')} ${mask('month')}</div>
                  <div class="peak"><span class="pk-name">${MONTH_NAMES[peak]}</span><span class="pk-n">${max} ${noun(max, 'movie')}<small>An average month was ${avg}</small></span></div>
                  <div class="months">${d.months.map((n, i) => `<div class="mcol${i === peak ? ' peak' : ''}"><b class="mnum">${n}</b><div class="mbar" style="height:${(1.5 + n / max * 24).toFixed(1)}cqw"></div><span>${MONTHS[i]}</span></div>`).join('')}</div>
                  <div class="night">${mask('Movie night was')} ${mask(DAY_NAMES[top], 'hl')}</div>
                  <div class="days">${d.weekdays.map(([day, n]) => `<div class="dcol${day === top ? ' top' : ''}"><b class="dtile" style="--a:${(6 + n / wmax * 28).toFixed(0)}%" data-n="${n}">0</b><span>${day}</span></div>`).join('')}</div>
                  <div class="wfacts">
                    <div class="wfact"><b data-n="${d.streak}">0</b><div>${noun(d.streak, 'Day')} in a row<small>Your longest streak</small></div></div>
                    <div class="wfact"><b data-n="${d.bigDay.n}">0</b><div>${noun(d.bigDay.n, 'Movie')} in a day<small>${fmtDate(d.bigDay.date)}, your record</small></div></div>
                  </div>
                </div>
              </div>`;
          }

          function buildWhen(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), night = qa('.night .mi');
            const pk = q('.pk-name'), pkn = q('.pk-n'), bars = qa('.mbar'), mnums = qa('.mnum'), peakBar = q('.mcol.peak .mbar');
            const mLabels = qa('.mcol span'), dLabels = qa('.dcol span'), tiles = qa('.dtile'), topTile = q('.dcol.top .dtile');
            const facts = qa('.wfact'), factNums = qa('.wfact b');
            const shakeEl = q('.shake');
            fitText(pk, pk.textContent.toUpperCase(), DISPLAY, W * 0.2, q('.content').clientWidth * 0.6);

            gsap.set([...head, ...night], { yPercent: 115 });
            gsap.set(bars, { scaleY: 0 });
            gsap.set([pk, pkn, ...mLabels, ...dLabels], { opacity: 0 });
            gsap.set(mnums, { opacity: 0, y: W * 0.02 });
            gsap.set(tiles, { scale: 0 });
            gsap.set(facts, { opacity: 0, y: W * 0.04 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            tl.to(mLabels, { opacity: 1, duration: 0.4, stagger: 0.04 }, 0.7);
            // each month's bar rises, then its count settles on top
            tl.to(bars, { scaleY: 1, duration: 0.9, ease: 'expo.out', stagger: 0.07 }, 0.8);
            tl.to(mnums, { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out', stagger: 0.07 }, 1.15);
            const PK = 0.8 + bars.length * 0.07 + 0.6;
            tl.fromTo(peakBar, { scaleY: 1 }, { scaleY: 1.1, duration: 0.18, yoyo: true, repeat: 1, ease: 'power2.out', immediateRender: false }, PK);
            tl.fromTo(pk, { opacity: 0, scale: 1.7, rotation: -6 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(2.2)', immediateRender: false }, PK);
            tl.add(shake(shakeEl, 0.8, 0.3), PK + 0.15);
            tl.to(pkn, { opacity: 1, duration: 0.5 }, PK + 0.45);

            // movie night: each weekday is a tile with its count, the busiest one lights up
            const NT = PK + 1.3;
            tl.to(night, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, NT);
            tl.to(dLabels, { opacity: 1, duration: 0.4, stagger: 0.05 }, NT + 0.3);
            tiles.forEach((tile, k) => {
              const t = NT + 0.35 + k * 0.08;
              tl.to(tile, { scale: 1, duration: 0.6, ease: 'back.out(2.4)' }, t);
              tl.add(countTo(tile, +tile.dataset.n, 0.8), t + 0.1);
            });
            tl.fromTo(topTile, { scale: 1 }, { scale: 1.2, duration: 0.2, yoyo: true, repeat: 1, ease: 'power2.out', immediateRender: false }, NT + 1.3);

            // two record-holders to finish
            const FT = NT + 1.8;
            facts.forEach((f, k) => {
              tl.to(f, { opacity: 1, y: 0, duration: 0.6, ease: 'back.out(2)' }, FT + k * 0.45);
              tl.add(countTo(factNums[k], +factNums[k].dataset.n, 0.7), FT + k * 0.45 + 0.15);
            });
            tl.call(() => ctx.loops.push(gsap.to(topTile, { scale: 1.06, duration: 1.2 * B, yoyo: true, repeat: -1, ease: 'sine.inOut' })), null, FT + 1.4);
          }

          // ---------- where you watched: couch vs cinema + the big screen ----------
          // At home vs in theaters, then two ticket stubs from the big screen: the best movie you saw in a theater and
          // your busiest month at the movies. (The app records home vs theater, not which streaming service, so there's
          // no streaming breakdown here.)
          function renderWhere(d) {
            const home = d.home != null ? d.home : d.movies - d.theater, all = home + d.theater || 1, hp = home / all * 100;
            const tb = d.theaterBest, h = d.habits;
            return `
              <div class="shake">
                <div class="content">
                  <div class="headline">${mask('Where you')} ${mask('watched')}</div>
                  <div class="venue">
                    <div class="vside home">${ICONS.couch}<b class="vnum" data-n="${home}">0</b><span>at home</span></div>
                    <div class="vside th">${ICONS.ticket}<b class="vnum" data-n="${d.theater}">0</b><span>in theaters</span></div>
                  </div>
                  <div class="vbar"><i class="vh" data-w="${hp.toFixed(1)}"></i><i class="vt" data-w="${(100 - hp).toFixed(1)}"></i></div>
                  <div class="vpct"><b data-n="${Math.round(d.theater / all * 100)}">0%</b><span>seen in theaters</span></div>
                  ${tb ? `<div class="th-title">${mask('On the')} ${mask('big screen')}</div>
                  <div class="tks">
                    <div class="tk tk-best">
                      <img class="tk-post" src="${esc(tb.poster)}" alt="${esc(tb.title)} (${tb.year}) poster">
                      <div class="tk-body">
                        <span class="tk-lab">Best one you saw there</span>
                        <span class="tk-name" data-fit="2">${esc(tb.title)}</span>
                        <span class="tk-score"><b data-n="${tb.score}">0%</b><span class="tier ${tb.tier.toLowerCase()}">${esc(tb.tier)}-Tier</span></span>
                      </div>
                    </div>
                    ${h.theaterMonth ? `<div class="tk tk-month">
                      <span class="tk-lab">Busiest month<br>at the movies</span>
                      <span class="tk-mo"><b>${esc(h.theaterMonth)}</b><small>${h.theaterMonthN} trip${h.theaterMonthN === 1 ? '' : 's'}</small></span>
                    </div>` : ''}
                  </div>` : ''}
                </div>
              </div>`;
          }
          function buildWhere(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), stitle = qa('.th-title .mi');
            const sides = qa('.vside'), vnums = qa('.vnum'), vh = q('.vh'), vt = q('.vt'), ticket = q('.vside.th svg');
            const vpct = q('.vpct'), vpctN = q('.vpct b');
            const tks = qa('.tk'), tkScore = q('.tk-score b'), tkTier = q('.tk-score .tier'), tkMo = q('.tk-mo');
            const shakeEl = q('.shake');

            gsap.set([...head, ...stitle], { yPercent: 115 });
            gsap.set(sides, { opacity: 0, y: W * 0.04 });
            gsap.set(vpct, { opacity: 0, y: W * 0.03 });
            gsap.set([vh, vt], { width: '0%' });
            if (tks.length) gsap.set(tks, { x: (k) => (k % 2 ? -1 : 1) * W, rotation: (k) => (k % 2 ? -6 : 6) });
            if (tkTier) gsap.set(tkTier, { scale: 0 });
            if (tkMo) gsap.set(tkMo, { opacity: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            sides.forEach((s, k) => {
              tl.to(s, { opacity: 1, y: 0, duration: 0.6, ease: 'back.out(2)' }, 0.7 + k * 0.35);
              tl.add(countTo(vnums[k], +vnums[k].dataset.n, 1.2), 0.8 + k * 0.35);
            });
            tl.to(vh, { width: vh.dataset.w + '%', duration: 1.1, ease: 'expo.out' }, 1.3);
            tl.to(vt, { width: vt.dataset.w + '%', duration: 1.1, ease: 'expo.out' }, 1.3);
            tl.fromTo(ticket, { rotation: 0 }, { rotation: -14, duration: 0.12, yoyo: true, repeat: 3, ease: 'power1.inOut', immediateRender: false }, 2.1);
            tl.to(vpct, { opacity: 1, y: 0, duration: 0.6, ease: 'back.out(2)' }, 2.1);
            tl.add(countTo(vpctN, +vpctN.dataset.n, 1, '%'), 2.2);

            // the big screen: two ticket stubs slide in from opposite sides (only when they went to a theater)
            if (tks.length) {
              tl.to(stitle, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.12 }, 2.7);
              tl.to(tks[0], { x: 0, rotation: -1.5, duration: 0.9, ease: 'back.out(1.2)' }, 3.1);
              if (tkScore) tl.add(countTo(tkScore, +tkScore.dataset.n, 0.9, '%'), 3.6);
              if (tkTier) tl.to(tkTier, { scale: 1, duration: 0.45, ease: 'back.out(2.6)' }, 4.4);
              if (tks[1]) {
                tl.to(tks[1], { x: 0, rotation: 1.2, duration: 0.9, ease: 'back.out(1.2)' }, 4.6);
                // the month lands like a rubber stamp
                tl.fromTo(tkMo, { scale: 1.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(2)', transformOrigin: '100% 50%', immediateRender: false }, 5.25);
                tl.add(shake(shakeEl, 0.5, 0.25), 5.4);
              }
            }
            tl.call(() => ctx.loops.push(gsap.to(ticket, { rotation: -6, duration: 1.6, yoyo: true, repeat: -1, ease: 'sine.inOut' })), null, 3.4);
          }

          // ---------- your era: favorite decade + your oldest and newest movie ----------
          function renderEra(d) {
            const tot = d.decades.reduce((a, [, n]) => a + n, 0);
            const max = Math.max(...d.decades.map(([, n]) => n));
            const [pl, pn] = d.decades.find(([, n]) => n === max);
            const full = (l) => (l.length > 3 ? l : (/^[0-2]/.test(l) ? '20' : '19') + l);
            // Every decade gets its own column on ONE row, however many there are (a 1920s–2020s year used to
            // wrap into a second row over the text below). Six slots minimum, so a short span keeps its usual look.
            // Past six, the chart borrows a little of the side margins, the gaps tighten and each label stacks
            // the century small on top of "70s"; the numbers and labels shrink only as much as the column needs.
            // Bar heights (--q, tallest = 1) are shares of whatever height the page has left, up to the usual
            // 40cqw, so on a short screen the bars get shorter instead of spilling into the cards below.
            const cols = Math.max(6, d.decades.length), many = cols > 6;
            const gap = many ? 1.2 : 2, cw = ((many ? 92 : 86) - gap * (cols - 1)) / cols; // cqw
            const numFs = Math.min(4.8, cw / (String(max).length * 0.62)), labFs = Math.min(2.7, cw / (many ? 2.7 : 3.9));
            const label = (l) => (many ? `<span><small>${full(l).slice(0, 2)}</small>${full(l).slice(2)}</span>` : `<span>${full(l)}</span>`);
            return `
              <div class="shake">
                <div class="content">
                  <div class="headline">${mask('Your favorite')} ${mask('decade')}</div>
                  <div class="era"><span class="era-name">${full(pl)}</span><span class="era-n">${pn} ${noun(pn, 'movie')}<small>${Math.round(pn / tot * 100)}% of everything you watched</small></span></div>
                  <div class="decs${many ? ' many' : ''}" style="--cols:${cols};--gap:${gap}cqw;--nfs:${numFs.toFixed(2)}cqw;--lfs:${labFs.toFixed(2)}cqw">${d.decades.map(([l, n]) => `<div class="dec${l === pl ? ' peak' : ''}" style="--q:${((2 + n / max * 38) / 40).toFixed(3)}"><div class="dcol"><b class="dnum" data-n="${n}">0</b><div class="dbar"></div></div>${label(l)}</div>`).join('')}</div>
                  ${d.newest.year - d.oldest.year > 0 ? `<p class="span">${mask(`<b>${d.newest.year - d.oldest.year} ${noun(d.newest.year - d.oldest.year, 'year')}</b> between your oldest and newest`)}</p>` : ''}
                  <div class="ends">${[['Oldest', d.oldest], ['Newest', d.newest]].map(([lab, m]) => `<div class="endc"><img src="${esc(m.poster)}" alt="${esc(m.title)} poster"><div><small>${lab}</small><b>${m.year}</b><span data-fit="2">${esc(m.title)}</span></div></div>`).join('')}</div>
                </div>
              </div>`;
          }

          function buildEra(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi');
            const eraName = q('.era-name'), eraN = q('.era-n'), dbars = qa('.dbar'), dnums = qa('.dnum'), dLabels = qa('.dec span');
            const span = qa('.span .mi'), ends = qa('.endc'), endImgs = qa('.endc img');
            const shakeEl = q('.shake');

            gsap.set(head, { yPercent: 115 });
            gsap.set([eraName, eraN, ...dLabels], { opacity: 0 });
            gsap.set(dnums, { opacity: 0, y: W * 0.02 });
            gsap.set(dbars, { scaleY: 0 });
            gsap.set(span, { yPercent: 115 });
            gsap.set(ends, { x: (k) => (k ? W : -W), rotation: (k) => (k ? 4 : -4) });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            // the decades rise in order, oldest to newest, each count landing on top of its bar
            tl.to(dLabels, { opacity: 1, duration: 0.4, stagger: 0.08 }, 0.7);
            tl.to(dbars, { scaleY: 1, duration: 0.9, ease: 'expo.out', stagger: 0.12 }, 0.8);
            dnums.forEach((n, k) => {
              tl.to(n, { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out' }, 1.0 + k * 0.12);
              tl.add(countTo(n, +n.dataset.n, 0.8), 1.0 + k * 0.12);
            });
            const PK = 0.8 + dbars.length * 0.12 + 0.6;
            tl.fromTo(eraName, { opacity: 0, scale: 1.7, rotation: -6 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(2.2)', immediateRender: false }, PK);
            tl.add(shake(shakeEl, 0.8, 0.3), PK + 0.15);
            tl.to(eraN, { opacity: 1, duration: 0.5 }, PK + 0.4);
            // oldest slides in from the left, newest from the right
            tl.to(span, { yPercent: 0, duration: 0.8, ease: 'expo.out' }, PK + 0.9);
            ends.forEach((c, k) => tl.to(c, { x: 0, rotation: 0, duration: 0.9, ease: 'back.out(1.2)' }, PK + 1.3 + k * 0.35));
            tl.fromTo(endImgs, { rotationY: 90 }, { rotationY: 0, duration: 0.7, ease: 'back.out(1.6)', stagger: 0.35, immediateRender: false }, PK + 1.6);
          }

          // ---------- how grown-up was your year: a rating stamp, then every rating from G up to NC-17 ----------
          const MPA_ORDER = ['G', 'PG', 'PG-13', 'R', 'NC-17'];
          // [bar color, text on a filled tag]: gentle ratings run cool, mature ones run hot
          const MPA_HEAT = {
            G: ['color-mix(in srgb, var(--paper) 55%, var(--deep))', 'var(--ink)'],
            PG: ['var(--pop)', 'var(--ink)'],
            'PG-13': ['color-mix(in srgb, var(--pop) 45%, var(--hot))', 'var(--ink)'],
            R: ['var(--hot)', 'var(--paper)'],
            'NC-17': ['color-mix(in srgb, var(--hot) 55%, var(--deep))', 'var(--paper)'],
          };

          function renderRated(d) {
            const counts = Object.fromEntries(d.mpa);
            const tot = d.mpa.reduce((a, [, n]) => a + n, 0);
            const [top, topN] = d.mpa.reduce((a, b) => (b[1] > a[1] ? b : a));
            const mature = (counts.R || 0) + (counts['NC-17'] || 0);
            const heat = (l) => `--h:${(MPA_HEAT[l] || MPA_HEAT.PG)[0]};--t:${(MPA_HEAT[l] || MPA_HEAT.PG)[1]}`;
            const foot = mature
              ? `${mask(`<b>${mature} ${noun(mature, 'movie')}</b> ${mature === 1 ? 'was' : 'were'} rated R or higher.`)} ${mask("Not for the kids' table.")}`
              : `${mask('Not one R-rated movie all year.')} ${mask('<b>Squeaky clean.</b>')}`;
            const rows = MPA_ORDER.map((l) => {
              const n = counts[l] || 0;
              return `<div class="rrow${l === top ? ' top' : ''}" style="${heat(l)}"><span class="rtag">${esc(l)}</span><div class="rtrack"><i class="rbar" data-w="${(n / topN * 100).toFixed(1)}"></i></div><b class="rn" data-n="${n}">0</b><span class="rpct">${Math.round(n / tot * 100)}%</span></div>`;
            }).join('');
            return `
              <div class="shake">
                <div class="content">
                  <div class="headline"><div>${mask('Your year')}</div><div>${mask('was rated')}</div></div>
                  <div class="stampz">
                    <div class="stamp" style="${heat(top)}"><small>Rated</small><b>${esc(top)}</b></div>
                    <div class="ssub">${topN} ${noun(topN, 'movie')} · ${Math.round(topN / tot * 100)}% of your year</div>
                  </div>
                  <div class="ladder" style="--rnw:${Math.max(9, String(topN).length * 3.6).toFixed(1)}cqw">${rows}</div>
                  <p class="rfoot">${foot}</p>
                </div>
              </div>`;
          }

          function buildRated(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), foot = qa('.rfoot .mi');
            const stamp = q('.stamp'), ssub = q('.ssub'), rows = qa('.rrow'), bars = qa('.rbar'), nums = qa('.rn'), pcts = qa('.rpct');
            const topTag = q('.rrow.top .rtag'), shakeEl = q('.shake');

            gsap.set([...head, ...foot], { yPercent: 115 });
            gsap.set(stamp, { opacity: 0, scale: 2.6, rotation: -22 });
            gsap.set(ssub, { opacity: 0, y: W * 0.03 });
            gsap.set(rows, { opacity: 0, x: -W * 0.06 });
            gsap.set(pcts, { opacity: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            // the rating comes down like a rubber stamp
            const ST = 1.1, HIT = ST + 0.42;
            tl.to(stamp, { opacity: 1, scale: 1, rotation: -6, duration: 0.42, ease: 'power4.in' }, ST);
            tl.add(shake(shakeEl, 1, 0.3), HIT);
            if (!REDUCE) tl.fromTo(flash, { opacity: 0.14 }, { opacity: 0, duration: 0.4, immediateRender: false }, HIT);
            tl.to(ssub, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out' }, HIT + 0.45);

            // then the full ladder, gentlest at the top, most grown-up at the bottom
            const L0 = HIT + 1.1;
            rows.forEach((row, k) => {
              const t = L0 + k * 0.22;
              tl.to(row, { opacity: 1, x: 0, duration: 0.6, ease: 'power3.out' }, t);
              tl.to(bars[k], { width: bars[k].dataset.w + '%', duration: 0.9, ease: 'expo.out' }, t + 0.15);
              tl.add(countTo(nums[k], +nums[k].dataset.n, 0.8), t + 0.15);
              tl.to(pcts[k], { opacity: 1, duration: 0.4 }, t + 0.6);
            });
            const TT = L0 + rows.length * 0.22 + 0.5;
            if (topTag) tl.fromTo(topTag, { scale: 1 }, { scale: 1.12, duration: 0.18, yoyo: true, repeat: 1, ease: 'power2.out', immediateRender: false }, TT);
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.15 }, TT + 0.4);
            tl.call(() => ctx.loops.push(gsap.to(stamp, { rotation: -4, duration: 2.4, yoyo: true, repeat: -1, ease: 'sine.inOut' })), null, TT + 1.2);
          }

          // ---------- makes or breaks it: which part of a movie moves your overall score the most ----------
          const swayTier = (v, [a, b, c]) => (v >= a ? ['Deal-breaker', 'k1'] : v >= b ? ['Big deal', 'k2'] : v >= c ? ['Matters some', 'k3'] : ['Barely matters', 'k4']);
          const twoLineHead = (a, b) => `<div class="headline"><div>${mask(a)}</div><div>${mask(b)}</div></div>`;
          // counts up with a leading "+" (whole points, or one decimal for averaged figures)
          function countPlus(el, n, dur, dec = 0) {
            const o = { v: 0 };
            return gsap.to(o, { v: n, duration: dur, ease: 'power2.out', onUpdate: () => { el.textContent = '+' + o.v.toFixed(dec); } });
          }
          // score one of the ratings 10 points higher and your overall score goes up by about this much.
          // One clean bar per rating, colored by how much it matters, with the value sitting at the bar's tip.
          function renderSlope(d) {
            const rows = Object.entries(d.subSlope).sort((a, b) => b[1] - a[1]);
            const [topC, topV] = rows[0], [lowC, lowV] = rows[rows.length - 1];
            const even = rows.reduce((a, [, v]) => a + v, 0) / rows.length || 1; // an even share of the pull
            return `
              <div class="shake">
                <div class="content">
                  ${twoLineHead(`<span class="hl">${esc(topC)}</span> moves`, 'your score most')}
                  <div class="mlead"><div data-fit="1" data-fit-group="ml">${mask('When you rated one of these 10 points higher,')}</div><div data-fit="1" data-fit-group="ml">${mask('your overall score went up by about…')}</div></div>
                  <div class="mrows">${rows.map(([c, v]) => {
                    const [label, k] = swayTier(v, [even * 1.5, even, even * 0.5]);
                    return `<div class="mrow ${k}"><div class="mcat"><b>${esc(c)}</b><small>${label}</small></div><div class="gain"><i style="width:calc((100% - 21cqw) * ${(v / topV).toFixed(3)})"></i><span class="gval"><b data-v="${v}">+0.0</b><small>pts</small></span></div></div>`;
                  }).join('')}</div>
                  <p class="mfoot">${lowV > 0 ? mask(`To you, ${esc(topC.toLowerCase())} matters <b>${Math.round(topV / lowV)}×</b> as much as ${esc(lowC.toLowerCase())}.`) : mask(`${esc(lowC)} doesn't move your score at all.`)}</p>
                </div>
              </div>`;
          }

          function buildSlope(ctx) {
            const { el, tl } = ctx;
            const qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), lead = qa('.mlead .mi'), foot = qa('.mfoot .mi');
            const cats = qa('.mcat'), bars = qa('.gain i'), vals = qa('.gval'), nums = qa('.gval b');
            gsap.set([...head, ...lead, ...foot], { yPercent: 115 });
            gsap.set(cats, { opacity: 0, x: -W * 0.03 });
            gsap.set(vals, { opacity: 0 });
            gsap.set(bars, { scaleX: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.12 }, 0.3);
            tl.to(lead, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.12 }, 0.9);
            // each rating in turn: its name, then the bar shoots out and the points count up at its tip
            cats.forEach((cat, k) => {
              const t = 1.6 + k * 0.34;
              tl.to(cat, { opacity: 1, x: 0, duration: 0.45, ease: 'power3.out' }, t);
              tl.to(bars[k], { scaleX: 1, duration: 0.9, ease: 'expo.out' }, t + 0.15);
              tl.to(vals[k], { opacity: 1, duration: 0.3 }, t + 0.3);
              tl.add(countPlus(nums[k], +nums[k].dataset.v, 0.9, 1), t + 0.3);
            });
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.15 }, 1.6 + cats.length * 0.34 + 1.0);
          }

          // ---------- red pen: shared by "Easy grader or tough critic?", the report card and the notebook prep page ----------
          const PEN_LOOP = 'M118 8 C 166 6, 197 26, 195 60 C 193 96, 152 114, 98 113 C 44 112, 5 94, 5 60 C 5 28, 40 9, 126 13';
          const PEN_UNDER = 'M4 104 C 40 96, 70 112, 104 100 C 136 90, 166 108, 196 98';
          const MARKER = '"Permanent Marker", "Marker Felt", cursive';
          const TYPEFACE = '"Special Elite", "Courier New", monospace';
          // Pen paths are written on a 200x120 grid. penFit redraws one at the svg's real pixel size, so the stroke keeps
          // one even width instead of being stretched thick on the sides and thin on top.
          function penFit(svg) {
            const path = svg && svg.querySelector('path'), w = svg && svg.clientWidth, h = svg && svg.clientHeight;
            if (!path || !w || !h) return;
            path.setAttribute('d', path.dataset.d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (m, px, py) => `${(px * w / 200).toFixed(1)} ${(py * h / 120).toFixed(1)}`));
            svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
            path.style.strokeWidth = (stage.clientWidth * 0.009).toFixed(2);
            // dash the stroke by its real measured length (Safari ignores pathLength for dashes, which made the line pop in)
            const len = path.getTotalLength();
            path.style.strokeDasharray = `${len} ${len}`;
            path.style.strokeDashoffset = String(len);
            return len;
          }
          // A red-pen stroke: hidden until the moment it starts, then drawn at a pace you can follow. Flat line ends,
          // so the stroke has no dot sitting at its starting point before it moves. `quiet` = no scribble sound.
          function drawPen(tl, path, at, dur, quiet = false) {
            if (!path) return;
            const len = penFit(path.ownerSVGElement);
            if (!len) return;
            tl.set(path, { opacity: 1 }, at);
            tl.fromTo(path, { strokeDashoffset: len }, { strokeDashoffset: 0, duration: dur, ease: 'sine.inOut', immediateRender: false }, at);
            if (quiet) return;
            const owner = current;
            tl.call(() => wrSfx(owner, 'scribble', { dur }), null, at);
          }
          const penSvg = (d, style = '') => `<svg class="pen" viewBox="0 0 200 120" preserveAspectRatio="none" aria-hidden="true"${style ? ` style="${style}"` : ''}><path data-d="${d}" d="${d}"/></svg>`;

          // ---------- easy grader or tough critic: your average against IMDb's on the same movies ----------
          // Sits with the hottest takes, since both compare your scores with IMDb's.
          function renderGrader(d) {
            const vs = d.vsImdb, you = d.avgOverall, imdb = you - vs;
            const sp = d.vsImdbSplit, total = sp.lower + sp.same + sp.higher;
            const verdict = vs <= -3 ? 'Tough critic' : vs >= 3 ? 'Softie' : 'Fair judge';
            const side = sp.lower >= sp.higher ? 'lo' : 'hi';
            const gapTxt = `${vs < 0 ? '−' : vs > 0 ? '+' : ''}${Math.abs(vs).toFixed(1)}`;
            return `
              <div class="shake">
                <div class="content">
                  ${twoLineHead('Easy grader', 'or tough critic?')}
                  <div class="verdict"><div class="vwrap"><div class="vword">${esc(verdict)}</div>${penSvg(PEN_LOOP)}</div></div>
                  <div class="vs">
                    <div class="vs-head">Average score on the same movies</div>
                    <div class="vs-match">
                      <div class="vs-side you"><span class="vs-tag">You</span><b class="vs-num" data-v="${you}">0.0</b></div>
                      <div class="vs-gap ${vs < 0 ? 'lo' : 'hi'}"><b>${gapTxt}</b><small>points</small></div>
                      <div class="vs-side imdb"><span class="vs-tag">IMDb</span><b class="vs-num" data-v="${imdb}">0.0</b></div>
                    </div>
                    <div class="vs-split ${side}">
                      <div class="vs-count"><b class="vs-cn" data-n="${side === 'lo' ? sp.lower : sp.higher}">0</b><span><span>of ${total} ${noun(total, 'movie')}, you scored</span><span><em>${side === 'lo' ? 'lower' : 'higher'}</em> than IMDb</span></span></div>
                      <div class="vs-bar"><i class="lo" style="flex:${sp.lower}"></i><i class="eq" style="flex:${sp.same}"></i><i class="hi" style="flex:${sp.higher}"></i></div>
                      <div class="vs-key"><span class="lo">${sp.lower} lower</span><span class="eq">${sp.same} about the same</span><span class="hi">${sp.higher} higher</span></div>
                    </div>
                  </div>
                </div>
              </div>`;
          }

          function buildGrader(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi');
            const vwrap = q('.vwrap'), vword = q('.vword'), vpen = q('.vwrap .pen path');
            const box = q('.vs'), vhead = q('.vs-head'), sides = qa('.vs-side'), nums = qa('.vs-num'), gap = q('.vs-gap');
            const cn = q('.vs-cn'), cwords = qa('.vs-count > span > span'), bar = q('.vs-bar'), keys = qa('.vs-key span');
            // size the verdict so it and its pen circle stay well inside the page
            fitText(vword, vword.textContent, MARKER, W * 0.105, q('.content').clientWidth * 0.5);

            gsap.set(head, { yPercent: 115 });
            gsap.set(vword, { clipPath: 'inset(-20% 100% -20% 0%)' });
            gsap.set(box, { y: W * 0.12, opacity: 0 });
            gsap.set([vhead, ...cwords, ...keys], { opacity: 0 });
            gsap.set(sides, { opacity: 0, y: W * 0.03 });
            gsap.set(gap, { scale: 0 });
            gsap.set(cn, { opacity: 0 });
            gsap.set(bar, { clipPath: 'inset(0% 100% 0% 0% round 99px)' });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            // the verdict is scrawled on left to right, then circled in red pen
            tl.to(vword, { clipPath: 'inset(-20% 0% -20% 0%)', duration: 0.75, ease: 'power1.inOut' }, 1.0);
            drawPen(tl, vpen, 1.75, 0.75, true);

            // the case for it: your average against IMDb's on the same movies
            tl.to(box, { y: 0, opacity: 1, duration: 0.8, ease: 'back.out(1.3)' }, 2.5);
            tl.to(vhead, { opacity: 1, duration: 0.4 }, 2.75);
            tl.to(sides, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out', stagger: 0.15 }, 2.85);
            nums.forEach((n, k) => tl.add(countDec(n, +n.dataset.v, 1.0), 2.9 + k * 0.15));
            tl.to(gap, { scale: 1, duration: 0.55, ease: 'back.out(2.6)' }, 3.9);
            // …and how many movies went each way
            tl.to(cn, { opacity: 1, duration: 0.3 }, 4.4);
            tl.add(countTo(cn, +cn.dataset.n, 1.0), 4.4);
            tl.to(cwords, { opacity: 1, duration: 0.4, stagger: 0.12 }, 4.55);
            tl.to(bar, { clipPath: 'inset(0% 0% 0% 0% round 99px)', duration: 1.1, ease: 'power2.inOut' }, 4.7);
            tl.to(keys, { opacity: 1, duration: 0.4, stagger: 0.12 }, 5.4);
            tl.call(() => ctx.loops.push(gsap.to(vwrap, { rotation: -2, duration: 2.2, yoyo: true, repeat: -1, ease: 'sine.inOut' })), null, 6.2);
          }

          // ---------- your report card: the parts of a movie you grade easy or tough, against your own average ----------
          // The headline names your "teacher's pet", the rating you score highest; the footer puts the easiest and toughest
          // ratings in points against "the rest" (the average of the other five).
          function renderReport(d) {
            const rows = Object.entries(d.subAvg).sort((a, b) => b[1] - a[1]);
            const sum = rows.reduce((a, [, v]) => a + v, 0), mean = sum / rows.length;
            const span = Math.max(...rows.map(([, v]) => Math.abs(v - mean))) || 1;
            const [hiCat, hiV] = rows[0], [loCat, loV] = rows[rows.length - 1];
            const rest = (v) => (sum - v) / (rows.length - 1);
            const hiBy = Math.round(hiV - rest(hiV)), loBy = Math.round(rest(loV) - loV);
            const pts = (n) => (n >= 1 ? `about <b>${n} ${noun(n, 'point')}</b>` : '<b>less than a point</b>');
            return `
              <div class="shake">
                <div class="content">
                  ${twoLineHead("Teacher's pet:", `<span class="hl">${esc(hiCat)}</span>`)}
                  <div class="rcard">
                    <div class="rc-head"><span>Report card</span><span>${d.year}</span></div>
                    <div class="rc-row rc-axis"><span></span><div class="ax"><span>Tougher</span><span>Easier</span></div><span></span></div>
                    ${rows.map(([c, v], i) => {
                      const dev = v - mean, w = (Math.abs(dev) / span * 50).toFixed(1);
                      const mark = i === 0 ? penSvg(PEN_LOOP) : i === rows.length - 1 ? penSvg(PEN_UNDER) : '';
                      return `<div class="rc-row"><span class="rc-cat" data-fit="1" data-fit-group="rc">${esc(c)}</span><div class="rc-track"><i class="rc-bar ${dev >= 0 ? 'up' : 'down'}" style="${dev >= 0 ? 'left' : 'right'}:50%;width:${w}%"></i></div><span class="rc-vw"><b class="rc-val" data-v="${v}">0.0</b>${mark}</span></div>`;
                    }).join('')}
                  </div>
                  <p class="gfoot">${mask(`You're most lenient on <b>${esc(hiCat.toLowerCase())}</b>, ${pts(hiBy)} above the rest, and strictest on <b>${esc(loCat.toLowerCase())}</b>, ${pts(loBy)} below.`)}</p>
                </div>
              </div>`;
          }

          function buildReport(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), foot = qa('.gfoot .mi');
            const card = q('.rcard'), rows = qa('.rc-row:not(.rc-axis)'), axis = q('.rc-axis'), bars = qa('.rc-bar'), vals = qa('.rc-val');
            const rowPens = qa('.rc-vw .pen path');
            gsap.set([...head, ...foot], { yPercent: 115 });
            gsap.set(card, { y: W * 0.5, opacity: 0, rotation: 3 });
            gsap.set(axis, { opacity: 0 });
            gsap.set(bars, { scaleX: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            // the report card slides up and each rating's bar grows out from your average
            tl.to(card, { y: 0, opacity: 1, rotation: -1, duration: 0.9, ease: 'back.out(1.3)' }, 1.0);
            tl.to(axis, { opacity: 1, duration: 0.4 }, 1.4);
            rows.forEach((row, k) => {
              const t = 1.5 + k * 0.15;
              tl.to(bars[k], { scaleX: 1, duration: 0.8, ease: 'expo.out' }, t);
              tl.add(countDec(vals[k], +vals[k].dataset.v, 0.8), t);
            });
            // red pen: circle the easiest rating, scribble under the toughest
            const PN = 1.5 + rows.length * 0.15 + 0.5;
            drawPen(tl, rowPens[0], PN, 0.55, true);
            drawPen(tl, rowPens[1], PN + 0.7, 0.4, true);
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out' }, PN + 0.9);
            tl.call(() => ctx.loops.push(gsap.to(card, { rotation: -1.8, duration: 2.6, yoyo: true, repeat: -1, ease: 'sine.inOut' })), null, PN + 2);
          }

          // ---------- hottest takes: where you and IMDb disagreed most ----------
          // The kicker is built from the real numbers, so it only says "everyone hated it" when IMDb actually did.
          // Each score becomes a feeling (IMDb sits on its own scale, where 8.3+ is rare); same feeling = say who felt it more.
          const crowdFeel = (v) => (v >= 83 ? 'loved' : v >= 70 ? 'liked' : v >= 58 ? 'shrugged at' : v >= 45 ? 'disliked' : 'hated');
          const youFeel = (v) => (v >= 88 ? 'loved' : v >= 72 ? 'liked' : v >= 58 ? 'shrugged at' : v >= 40 ? 'disliked' : 'hated');
          function takeKicker(you, imdb) {
            const crowd = crowdFeel(imdb), mine = youFeel(you);
            const who = imdb >= 70 || imdb < 45 ? 'Everyone' : 'Most people';
            const more = crowd !== mine ? '' : you > imdb ? ' even more' : ' a little less';
            return `${who} ${crowd} it. You ${mine} it${more}.`;
          }

          function renderTakes(d) {
            return `
              <div class="shake">
                <div class="content">
                  <div class="headline">${mask('Your hottest')} ${mask('takes', 'hl')}</div>
                  <div class="takes">${d.takes.map((t) => {
                    const diff = t.you - t.imdb;
                    return `
                    <div class="take" style="--c:${t.kind === 'up' ? 'var(--hot)' : 'var(--deep)'}">
                      <img src="${esc(t.poster)}" alt="${esc(t.title)} poster">
                      <div class="tk">
                        <div class="tk-kicker">${esc(takeKicker(t.you, t.imdb))}</div>
                        <div class="tk-title" data-fit="3">${esc(t.title)}</div>
                        <div class="cmp you"><span>You</span><div class="bar"><i data-w="${t.you}"></i></div><b data-n="${t.you}">0</b></div>
                        <div class="cmp"><span>IMDb</span><div class="bar"><i data-w="${t.imdb}"></i></div><b data-n="${t.imdb}">0</b></div>
                        <span class="tier ${t.tier.toLowerCase()}">${esc(t.tier)}-Tier</span>
                      </div>
                      <div class="diff">${diff > 0 ? '+' : '−'}${Math.abs(diff)}</div>
                    </div>`;
                  }).join('')}</div>
                </div>
              </div>`;
          }

          function buildTakes(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), takes = qa('.take'), shakeEl = q('.shake');
            gsap.set(head, { yPercent: 115 });
            takes.forEach((tk, k) => {
              const dirx = k % 2 ? 1 : -1;
              gsap.set(tk, { x: dirx * W, rotation: dirx * 8, opacity: 0 });
              gsap.set($$(tk, '.bar i'), { width: '0%' });
              gsap.set([$(tk, '.tier'), $(tk, '.diff')], { opacity: 0 });
            });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            takes.forEach((tk, k) => {
              const t0 = 0.9 + k * 2.3, dirx = k % 2 ? 1 : -1;
              tl.to(tk, { x: 0, rotation: dirx * -1.2, opacity: 1, duration: 0.85, ease: 'back.out(1.3)' }, t0);
              $$(tk, '.cmp').forEach((row, j) => {
                const bar = $(row, '.bar i'), num = $(row, 'b');
                tl.to(bar, { width: bar.dataset.w + '%', duration: 1, ease: 'expo.out' }, t0 + 0.6 + j * 0.25);
                tl.add(countTo(num, +num.dataset.n, 1), t0 + 0.6 + j * 0.25);
              });
              tl.fromTo($(tk, '.tier'), { scale: 2, rotation: -14 }, { scale: 1, rotation: -3, opacity: 1, duration: 0.5, ease: 'back.out(2.4)', immediateRender: false }, t0 + 1.5);
              tl.fromTo($(tk, '.diff'), { scale: 2.6, rotation: -20 }, { scale: 1, rotation: 6, opacity: 1, duration: 0.5, ease: 'back.out(2.4)', immediateRender: false }, t0 + 1.8);
              tl.add(shake(shakeEl, 0.9, 0.3), t0 + 1.95);
            });
            tl.call(() => ctx.loops.push(gsap.to(qa('.diff'), { rotation: 2, duration: 1.4, yoyo: true, repeat: -1, ease: 'sine.inOut', stagger: 0.5 })), null, 0.9 + takes.length * 2.3 + 0.4);
          }

          // ---------- prep text pages: one line that tells you what's coming ----------
          const TEXT = {
            rewind: { motif: 'rewind', say: "Let's go back to the *beginning…*" },
            screen: { motif: 'screen', say: 'You spent a lot of time in front of the *screen* this year' },
            lanes: { motif: 'lanes', say: "You didn't stick to *one* *lane*" },
            type: { motif: 'type', say: 'You definitely had a *type*', bgword: 'type' },
            spot: { motif: 'spot', say: `The envelope, please… your *top-rated* movies of ${DATA.year}` },
            scan: { motif: 'scan', say: 'Time to find out what kind of movie fan *you* *are*' },
            lens: { motif: 'lens', say: 'But what were your movies actually *about?*' },
            thumb: { motif: 'thumb', say: 'Not every movie was a *hit…*' },
            curtain: { motif: 'curtain', say: 'And now… your own *awards* *show*' },
            crew: { motif: 'mega', say: 'Time to meet your *crew*' },
            cast: { motif: 'flash', say: 'And now, the *stars* of your year' },
            typewriter: { motif: 'typewriter', say: 'You had a *lot* to say this year' },
            next: { motif: 'screen', say: "But the story isn't *over…*" },
            clock: { motif: 'clock', say: "Let's talk about *when* you pressed play" },
            split: { motif: 'split', say: 'Couch or *cinema?*' },
            years: { motif: 'years', say: 'Where did your *time* *machine* keep landing?' },
            censor: { motif: 'censor', say: 'How *grown-up* did your year get?' },
            drivers: { motif: 'eq', say: 'What *makes* *or* *breaks* a movie for you?' },
            grader: { motif: 'paper', say: "Let's grade *your* *grading*" },
            heat: { motif: 'heat', say: 'Time for your *hottest* *takes*' },
          };

          function renderText(cfg) {
            const words = cfg.say.split(' ').map((w) => {
              const hl = w.length > 2 && w.startsWith('*') && w.endsWith('*');
              const bar = cfg.motif === 'censor' ? `<i class="cbar${hl ? ' last' : ''}"></i>` : '';
              return `<span class="w"><span class="wi${hl ? ' hl' : ''}">${esc(hl ? w.slice(1, -1) : w)}</span>${bar}</span>`;
            }).join(' ');
            const say = `<div class="say">${words}</div>`;
            const bg = {
              rewind: Array.from({ length: 5 }, () => '<i class="trk"></i>').join(''),
              type: `<div class="bgword" aria-hidden="true">${esc(cfg.bgword || '')}</div>`,
              spot: '<div class="beam"></div>',
              lanes: '<div class="lanes"><i></i><i></i><i></i></div>',
              scan: '<i class="scanline"></i>',
              split: `<div class="half ha"><span class="hic">${ICONS.couch}</span></div><div class="half hb"><span class="hic">${ICONS.ticket}</span></div>`,
              years: `<div class="yr" aria-hidden="true">${DATA.year}</div>`,
              heat: Array.from({ length: 16 }, () => '<i class="emb-dot"></i>').join(''),
              eq: `<div class="eqbars">${'<i></i>'.repeat(16)}</div>`,
              paper: '<i class="margin"></i>',
              flash: Array.from({ length: 7 }, () => '<i class="pap"></i>').join(''),
              curtain: '<div class="curt cl"></div><div class="curt cr"></div>',
              credits: `<div class="crolls">${Array.from({ length: 2 }, () => ['Directed by', 'Starring', 'Written by', 'Produced by', 'Music by', 'Edited by', 'Casting by', 'Costumes by', 'Sound by'].map((x) => `<span>${x}</span>`).join('')).join('')}</div>`,
            }[cfg.motif] || '';
            let body = say;
            if (cfg.motif === 'rewind') body = `<svg class="rw" viewBox="0 0 40 20" aria-hidden="true"><path d="M20 0 L0 10 L20 20 Z M40 0 L20 10 L40 20 Z"/></svg>${say}`;
            if (cfg.motif === 'screen') body = `<div class="tv"><div class="tv-glow"></div><div class="tv-scan"></div>${say}</div>`;
            if (cfg.motif === 'clock') body = `${CLOCK_SVG}${say}`;
            if (cfg.motif === 'mega') body = `<svg class="mega" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>${say}`;
            if (cfg.motif === 'lens') body = `<svg class="lens" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m21 21-5.6-5.6"/></svg>${say}`;
            if (cfg.motif === 'thumb') body = `<svg class="thumb" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/></svg>${say}`;
            if (cfg.motif === 'typewriter') body = say.replace(/<\/div>$/, '<i class="caret"></i></div>');
            if (cfg.motif === 'paper') body = `<div class="circ">${say}${penSvg(PEN_LOOP)}</div>`;
            return `<div class="shake">${bg}<div class="content">${body}</div></div>`;
          }

          function buildText(ctx, cfg) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth, H = stage.clientHeight;
            const words = qa('.say .wi'), hls = qa('.say .wi.hl'), shakeEl = q('.shake');
            const idle = [];
            let start = 0.6, hlAt = null;
            gsap.set(words, { yPercent: 110 });

            if (cfg.motif === 'rewind') {
              // VHS rewind: tracking lines roll down the screen while the ◀◀ shudders
              const rw = q('.rw'), trk = qa('.trk');
              trk.forEach((b, k) => { b.style.height = (0.8 + (k % 3) * 0.6) + 'cqw'; });
              gsap.set(rw, { xPercent: 80, opacity: 0 });
              gsap.set(trk, { opacity: 0 });
              tl.to(rw, { xPercent: 0, opacity: 1, duration: 0.7, ease: 'back.out(2)' }, 0.25);
              tl.to(rw, { x: -W * 0.03, duration: 0.07, repeat: 9, yoyo: true, ease: 'none' }, 0.6);
              tl.fromTo(trk, { y: 0, opacity: 1 }, { y: H * 1.1, duration: 0.55, ease: 'none', stagger: { each: 0.09, repeat: 1 }, immediateRender: false }, 0.4);
              tl.set(trk, { opacity: 0 }, 1.9);
              tl.call(() => wrSfx(ctx, 'rewind', { dur: 1.6 }), null, 0.25);
              start = 1.2;
              idle.push(() => gsap.timeline({ repeat: -1, repeatDelay: 1.8 }).to(rw, { x: -W * 0.035, duration: 0.16, ease: 'power2.out' }).to(rw, { x: 0, duration: 0.6, ease: 'elastic.out(1, 0.5)' }));
            } else if (cfg.motif === 'screen') {
              // an old TV powers on (line, then full picture) and the words appear on it
              const tv = q('.tv'), glow = q('.tv-glow');
              gsap.set(tv, { scaleX: 0.25, scaleY: 0.012, opacity: 0 });
              tl.set(tv, { opacity: 1 }, 0.3);
              tl.to(tv, { scaleX: 1, duration: 0.45, ease: 'power3.out' }, 0.3);
              tl.to(tv, { scaleY: 1, duration: 0.6, ease: 'expo.out' }, 0.72);
              if (!REDUCE) tl.fromTo(flash, { opacity: 0.12 }, { opacity: 0, duration: 0.35, immediateRender: false }, 0.72);
              tl.call(() => wrSfx(ctx, 'tvOn'), null, 0.3); // its picture-open zap lands at 0.72
              start = 1.35;
              idle.push(() => gsap.to(glow, { opacity: 'random(0.82, 1)', duration: 0.14, repeat: -1, repeatRefresh: true, ease: 'none' }));
            } else if (cfg.motif === 'type') {
              // a giant outlined word drifts behind the line
              const bw = q('.bgword');
              gsap.set(bw, { xPercent: 30, opacity: 0 });
              tl.to(bw, { xPercent: 0, opacity: 0.2, duration: 1.4, ease: 'expo.out' }, 0.2);
              tl.call(() => wrSfx(ctx, 'whoosh', { dur: 1.1, level: 0.7 }), null, 0.2);
              idle.push(() => gsap.to(bw, { xPercent: -10, duration: 6, yoyo: true, repeat: -1, ease: 'sine.inOut' }));
            } else if (cfg.motif === 'spot') {
              // a spotlight swings in and finds the words
              const beam = q('.beam');
              gsap.set(beam, { rotation: 38, opacity: 0 });
              tl.to(beam, { opacity: 1, duration: 0.5 }, 0.2);
              tl.to(beam, { rotation: 0, duration: 1.3, ease: 'power3.inOut' }, 0.2);
              tl.call(() => { wrSfx(ctx, 'envelope', { dur: 1.3 }); if (wrAudio) wrAudio.duck(0.45, 1.5); }, null, 0.2); // a drumroll while the beam swings, a snare hit + crash as it lands
              start = 1.1;
              idle.push(() => gsap.to(beam, { rotation: 4, duration: 3, yoyo: true, repeat: -1, ease: 'sine.inOut' }));
            } else if (cfg.motif === 'lanes') {
              // highway lane markings race past under the words
              const lanes = q('.lanes');
              gsap.set(lanes, { opacity: 0 });
              tl.to(lanes, { opacity: 1, duration: 0.6 }, 0.2);
              tl.call(() => wrSfx(ctx, 'whoosh', { dur: 0.8 }), null, 0.2);
              qa('.lanes i').forEach((ln, k) => ctx.loops.push(gsap.fromTo(ln, { x: 0 }, { x: -W * 0.16, duration: [0.45, 0.32, 0.55][k % 3], repeat: -1, ease: 'none' })));
              start = 0.5;
            } else if (cfg.motif === 'scan') {
              // a scanner line reads the page as the words appear
              const sl = q('.scanline');
              tl.fromTo(sl, { y: H * 0.22, opacity: 0 }, { opacity: 1, duration: 0.2 }, 0.3);
              tl.to(sl, { y: H * 0.78, duration: 1.8, ease: 'power1.inOut' }, 0.3);
              tl.call(() => wrSfx(ctx, 'analyze', { dur: 1.8 }), null, 0.3);
              tl.to(sl, { opacity: 0.3, duration: 0.4 }, 2.1);
              start = 0.5;
              idle.push(() => gsap.fromTo(sl, { y: H * 0.78 }, { y: H * 0.22, duration: 3, yoyo: true, repeat: -1, ease: 'sine.inOut' }));
            } else if (cfg.motif === 'clock') {
              // a clock's hands race through a time-lapse, then settle
              const clk = q('.clk'), mh = q('.clk-m'), hh = q('.clk-h');
              gsap.set(clk, { scale: 0, rotation: -30 });
              tl.to(clk, { scale: 1, rotation: 0, duration: 0.8, ease: 'back.out(2)' }, 0.2);
              tl.fromTo(mh, { rotation: 0 }, { rotation: 1440, svgOrigin: '50 50', duration: 2.2, ease: 'power2.inOut', immediateRender: false }, 0.4);
              tl.fromTo(hh, { rotation: 0 }, { rotation: 120, svgOrigin: '50 50', duration: 2.2, ease: 'power2.inOut', immediateRender: false }, 0.4);
              tl.call(() => wrSfx(ctx, 'pop'), null, 0.3);
              tl.call(() => wrSfx(ctx, 'clock', { dur: 2.2 }), null, 0.4);
              start = 1.0;
              idle.push(() => gsap.to(mh, { rotation: '+=360', svgOrigin: '50 50', duration: 10, repeat: -1, ease: 'none' }));
            } else if (cfg.motif === 'split') {
              // the screen splits: couch colors from one side, cinema colors from the other
              const ha = q('.ha'), hb = q('.hb'), icons = qa('.hic');
              gsap.set([ha, hb], { skewX: -12 });
              gsap.set(icons, { skewX: 12, scale: 0 });
              gsap.set(ha, { xPercent: -110 });
              gsap.set(hb, { xPercent: 110 });
              tl.to(ha, { xPercent: 0, duration: 0.9, ease: 'expo.out' }, 0.2);
              tl.to(hb, { xPercent: 0, duration: 0.9, ease: 'expo.out' }, 0.32);
              tl.add(shake(shakeEl, 0.7, 0.3), 0.75);
              tl.call(() => wrSfx(ctx, 'whoosh'), null, 0.2);
              tl.call(() => wrSfx(ctx, 'thud'), null, 0.75);
              tl.to(icons, { scale: 1, duration: 0.6, ease: 'back.out(2.4)', stagger: 0.15 }, 1.0);
              start = 0.9;
              idle.push(() => gsap.to(icons, { y: -W * 0.012, duration: 1.6, yoyo: true, repeat: -1, ease: 'sine.inOut', stagger: 0.4 }));
            } else if (cfg.motif === 'years') {
              // a time machine: the giant year spins backwards, faster and faster, then lands on "????"
              const yr = q('.yr'), o = { v: DATA.year };
              tl.to(yr, { opacity: 0.3, duration: 0.5 }, 0.2);
              tl.to(o, { v: 1950, duration: 2.3, ease: 'power2.in', onUpdate: () => { yr.textContent = String(Math.round(o.v)); } }, 0.2);
              tl.to(yr, { x: W * 0.012, duration: 0.05, repeat: 5, yoyo: true, ease: 'none' }, 2.2);
              tl.call(() => { yr.textContent = '????'; }, null, 2.5);
              tl.call(() => wrSfx(ctx, 'ticks', { dur: 2.2 }), null, 0.25);
              tl.call(() => wrSfx(ctx, 'thud'), null, 2.5);
              tl.fromTo(yr, { scale: 1.12 }, { scale: 1, duration: 0.7, ease: 'elastic.out(1, 0.4)', immediateRender: false }, 2.5);
              start = 0.6;
            } else if (cfg.motif === 'eq') {
              // a mixing-desk equalizer bounces along the bottom
              const bars = qa('.eqbars i');
              gsap.set(bars, { opacity: 0 });
              tl.to(bars, { opacity: 1, duration: 0.4, stagger: 0.02 }, 0.2);
              bars.forEach((b) => ctx.loops.push(gsap.to(b, { scaleY: () => r(0.12, 1), duration: () => r(0.18, 0.42), ease: 'sine.inOut', repeat: -1, repeatRefresh: true })));
              start = 0.5;
            } else if (cfg.motif === 'lens') {
              // a magnifying glass drops in and scans back and forth
              const lens = q('.lens');
              gsap.set(lens, { scale: 0, rotation: -40 });
              tl.to(lens, { scale: 1, rotation: 0, duration: 0.7, ease: 'back.out(2)' }, 0.2);
              tl.call(() => wrSfx(ctx, 'pop'), null, 0.3);
              start = 0.7;
              idle.push(() => gsap.to(lens, { x: W * 0.12, rotation: 8, duration: 1.4, yoyo: true, repeat: -1, ease: 'sine.inOut' }));
            } else if (cfg.motif === 'thumb') {
              // a thumbs-down drops and lands with a thud
              const th = q('.thumb');
              gsap.set(th, { y: -H * 0.35, opacity: 0 });
              tl.to(th, { y: 0, opacity: 1, duration: 0.9, ease: 'bounce.out' }, 0.2);
              tl.add(shake(shakeEl, 0.6, 0.25), 0.55);
              tl.call(() => wrSfx(ctx, 'thud'), null, 0.55);
              start = 0.8;
              idle.push(() => gsap.to(th, { rotation: -8, duration: 1.2, yoyo: true, repeat: -1, ease: 'sine.inOut' }));
            } else if (cfg.motif === 'curtain') {
              // the curtains part, then the words come up on stage
              const cl = q('.curt.cl'), cr = q('.curt.cr');
              tl.to(cl, { xPercent: -100, duration: 1.3, ease: 'power2.inOut' }, 0.4);
              tl.to(cr, { xPercent: 100, duration: 1.3, ease: 'power2.inOut' }, 0.4);
              tl.call(() => wrSfx(ctx, 'whoosh', { dur: 1.3, level: 0.6 }), null, 0.4);
              start = 1.2;
            } else if (cfg.motif === 'mega') {
              // a director's megaphone pops in and calls out every so often
              const mg = q('.mega');
              gsap.set(mg, { scale: 0, rotation: -30 });
              tl.to(mg, { scale: 1, rotation: 0, duration: 0.7, ease: 'back.out(2.2)' }, 0.2);
              tl.call(() => wrSfx(ctx, 'mega'), null, 0.3);
              start = 0.7;
              idle.push(() => gsap.timeline({ repeat: -1, repeatDelay: 1.4 }).to(mg, { rotation: -10, scale: 1.08, duration: 0.12, yoyo: true, repeat: 3, ease: 'power1.inOut' }));
            } else if (cfg.motif === 'flash') {
              // camera flashes pop around the words, like a red carpet: a burst of them first, then every so often.
              // ONE chain fires them (taking the seven flash dots in turn, so a dot is never reused mid-flash). Only the
              // opening burst clicks, each at the same moment as its flash; the slower pops after it are silent.
              const paps = qa('.pap');
              let n = 0, next = null;
              const pop = () => {
                if (ctx.dead) return;
                const pp = paps[n % paps.length], burst = n < 9;
                n++;
                gsap.set(pp, { left: `${r(6, 94)}%`, top: `${r(6, 94)}%`, scale: r(0.6, 1.2) });
                gsap.timeline().fromTo(pp, { opacity: 0 }, { opacity: 1, duration: 0.05 }).to(pp, { opacity: 0, duration: 0.35, ease: 'power2.out' });
                if (burst) wrSfx(ctx, 'flash');
                next = gsap.delayedCall(burst ? r(0.14, 0.34) : r(0.45, 1.2), pop);
              };
              ctx.loops.push({ kill: () => { if (next) next.kill(); } });
              tl.call(pop, null, 0.3);
              start = 0.5;
            } else if (cfg.motif === 'credits') {
              // faint credits scroll up behind the words
              const roll = q('.crolls');
              ctx.loops.push(gsap.fromTo(roll, { yPercent: 0 }, { yPercent: -50, duration: 16, ease: 'none', repeat: -1 }));
              start = 0.5;
            } else if (cfg.motif === 'typewriter') {
              // typed one word at a time, with a blinking cursor
              gsap.set(words, { yPercent: 0, opacity: 0 });
              tl.to(words, { opacity: 1, duration: 0.01, stagger: 0.22 }, 0.5);
              words.forEach((w, k) => tl.call(() => wrSfx(ctx, 'type'), null, 0.5 + k * 0.22));
              tl.call(() => wrSfx(ctx, 'bell'), null, 0.5 + words.length * 0.22 + 0.15);
              ctx.loops.push(gsap.to(q('.caret'), { opacity: 0, duration: 0.45, repeat: -1, yoyo: true, ease: 'steps(1)' }));
              start = 0.5;
            } else if (cfg.motif === 'paper') {
              // notebook paper; once the question is written, a red pen slowly circles it
              start = 0.4;
              drawPen(tl, q('.circ .pen path'), start + words.length * 0.11 + 0.9, 0.8);
            } else if (cfg.motif === 'censor') {
              // every word is blacked out like a censored script; the bars peel away, the highlighted word last
              const bars = qa('.cbar'), plain = qa('.cbar:not(.last)'), last = qa('.cbar.last');
              gsap.set(bars, { scaleX: 0, transformOrigin: '0% 50%' });
              tl.to(bars, { scaleX: 1, duration: 0.3, ease: 'power3.out', stagger: 0.07 }, 0.2);
              start = 0.5;
              tl.set(bars, { transformOrigin: '100% 50%' }, 1.3);
              tl.to(plain, { scaleX: 0, duration: 0.35, ease: 'power3.in', stagger: 0.12 }, 1.4);
              const LAST = 1.4 + plain.length * 0.12 + 0.6;
              tl.to(last, { scaleX: 0, duration: 0.3, ease: 'power3.in' }, LAST);
              tl.call(() => wrSfx(ctx, 'scribble', { dur: 0.3 + bars.length * 0.07 }), null, 0.2);
              tl.call(() => wrSfx(ctx, 'rip'), null, LAST);
              tl.add(shake(shakeEl, 0.6, 0.25), LAST + 0.3);
              hlAt = LAST + 0.3;
            } else if (cfg.motif === 'heat') {
              // embers drift up the screen, over the sound of a fire that crackles for a few seconds and then dies down
              tl.call(() => wrSfx(ctx, 'fire'), null, 0.2);
              qa('.emb-dot').forEach((e) => {
                const d = r(2.4, 4.2), delay = r(0, 2.4);
                ctx.loops.push(
                  gsap.fromTo(e, { x: () => r(0, W), y: H * 1.04, scale: () => r(0.5, 1.3) }, { y: () => H * r(0.1, 0.45), x: () => `+=${r(-W * 0.08, W * 0.08)}`, duration: d, delay, ease: 'power1.out', repeat: -1, repeatRefresh: true }),
                  gsap.fromTo(e, { opacity: 0 }, { opacity: 0.9, duration: d / 2, delay, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
                );
              });
              start = 0.6;
            }

            tl.to(words, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.11 }, start);
            const end = hlAt ?? start + words.length * 0.11 + 0.45;
            if (hls.length) tl.fromTo(hls, { scale: 1.22 }, { scale: 1, duration: 0.9, ease: 'elastic.out(1, 0.45)', stagger: 0.06, immediateRender: false }, end);
            if (cfg.motif === 'type') { tl.add(shake(shakeEl, 0.7, 0.3), end); tl.call(() => wrSfx(ctx, 'thud'), null, end); }
            tl.call(() => { idle.forEach((make) => ctx.loops.push(make())); }, null, end + 0.8);
          }

          // ---------- first watch of the year: an admission ticket ----------
          function renderFirst(d) {
            const f = d.first;
            return `
              <div class="shake">
                <div class="content">
                  <div class="headline"><div>${mask('Your first')}</div><div>${mask('movie of')} ${mask(d.year, 'hl')}</div></div>
                  <div class="tz">
                    <div class="ticket">
                      <div class="tmain">
                        <img class="tposter" src="${esc(f.poster)}" alt="${esc(f.title)} poster">
                        <div class="tinfo">
                          <div class="tadmit">Admit one</div>
                          <div class="ttitle" data-fit="3">${esc(f.title)}</div>
                          <div class="tmeta">${joinDot(f.year, esc(f.director))}</div>
                          <div class="tdate"><b>${fmtDate(f.watched)}</b><span>${esc(f.method)}</span></div>
                          <div class="tscore"><span class="tpct">0%</span><span class="tier ${f.tier.toLowerCase()}">${esc(f.tier)}-Tier</span></div>
                        </div>
                      </div>
                      <div class="tstub"><span>No. 0001 · ${d.year}</span></div>
                      <div class="seal" aria-hidden="true"><b>1st</b><small>of ${d.year}</small></div>
                    </div>
                  </div>
                  <p class="ffoot">${mask('You kicked off the year')} ${mask(f.runtime > 0 ? `with <b>${fmtRuntime(f.runtime)}</b> of ${endDot(esc(f.title))}` : `with ${endDot(esc(f.title))}`)}</p>
                </div>
              </div>`;
          }

          function buildFirst(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth, H = stage.clientHeight;
            const head = qa('.headline .mi'), foot = qa('.ffoot .mi');
            const ticket = q('.ticket'), poster = q('.tposter'), info = qa('.tinfo > *'), stub = q('.tstub span');
            const pct = q('.tpct'), tier = q('.tscore .tier'), seal = q('.seal');
            const shakeEl = q('.shake');

            gsap.set([...head, ...foot], { yPercent: 115 });
            gsap.set(ticket, { y: H * 0.7, rotation: 14 });
            gsap.set(poster, { opacity: 0, scale: 1.12 });
            gsap.set(info, { opacity: 0, x: W * 0.04 });
            gsap.set([stub, tier], { opacity: 0 });
            gsap.set(seal, { opacity: 0, scale: 2.6, rotation: 30 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.13 }, 0.3);
            tl.to(ticket, { y: 0, rotation: -2, duration: 1.2, ease: 'back.out(1.15)' }, 1.0);
            tl.to(poster, { opacity: 1, scale: 1, duration: 0.9, ease: 'power3.out' }, 1.6);
            tl.to(info, { opacity: 1, x: 0, duration: 0.6, ease: 'power3.out', stagger: 0.14 }, 1.9);
            tl.to(stub, { opacity: 1, duration: 0.6 }, 2.2);
            tl.add(countTo(pct, DATA.first.score, 1.1, '%'), 2.6);
            tl.fromTo(tier, { scale: 2, rotation: -14 }, { scale: 1, rotation: -3, opacity: 1, duration: 0.55, ease: 'back.out(2.4)', immediateRender: false }, 3.4);
            tl.to(seal, { opacity: 1, scale: 1, rotation: -12, duration: 0.55, ease: 'back.out(2.2)' }, 4.0);
            tl.add(shake(shakeEl, 0.9, 0.32), 4.2);
            if (!REDUCE) tl.fromTo(flash, { opacity: 0.14 }, { opacity: 0, duration: 0.4, immediateRender: false }, 4.2);
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.15 }, 4.8);

            tl.call(() => {
              ctx.loops.push(
                gsap.to(ticket, { rotation: -0.8, y: -W * 0.01, duration: 2.4, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
                gsap.to(seal, { rotation: -6, duration: 3, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
              );
            }, null, 5.6);
          }

          // ---------- slide 2: movie count ----------
          function renderCount(d) {
            const cols = String(d.movies).split('').map((ch, k) => {
              const target = +ch, seq = [];
              for (let c = 0; c < 2 + k; c++) for (let n = 0; n < 10; n++) seq.push(n);
              for (let n = 0; n <= target; n++) seq.push(n);
              seq.push((target + 1) % 10); // one past the target so the overshoot has a digit to show
              return `<span class="col" data-n="${seq.length - 2}" data-len="${seq.length}"><span class="rd">${seq.map((n) => `<span>${n}</span>`).join('')}</span></span>`;
            }).join('');
            const FR = [
              'color-mix(in srgb, var(--deep) 45%, var(--ink))', 'var(--ink)', 'color-mix(in srgb, var(--hot) 38%, var(--ink))',
              'color-mix(in srgb, var(--deep) 70%, var(--ink))', 'color-mix(in srgb, var(--deep) 25%, var(--ink))', 'color-mix(in srgb, var(--pop) 20%, var(--ink))',
            ];
            const strip = (seed) => {
              const ten = Array.from({ length: 10 }, (_, k) => FR[(k * 5 + seed * 3) % FR.length]);
              return [...ten, ...ten].map((c) => `<div class="frame" style="--c:${c}"></div>`).join('');
            };
            const holes = Array.from({ length: 6 }, (_, k) => {
              const a = k * Math.PI / 3;
              return `<circle cx="${(50 + 27 * Math.cos(a)).toFixed(2)}" cy="${(50 + 27 * Math.sin(a)).toFixed(2)}" r="11" fill="#000"/>`;
            }).join('');
            return `
              <div class="shake">
                <div class="strips">${[0, 1, 2].map((s) => `<div class="strip"><div class="strip-inner">${strip(s)}</div></div>`).join('')}</div>
                <svg class="reel" viewBox="0 0 100 100" aria-hidden="true">
                  <defs><mask id="reel-holes"><rect width="100" height="100" fill="#fff"/><circle cx="50" cy="50" r="6" fill="#000"/>${holes}<circle cx="50" cy="50" r="44" fill="none" stroke="#000" stroke-width="1.4"/></mask></defs>
                  <g class="reel-g"><circle cx="50" cy="50" r="49" fill="currentColor" mask="url(#reel-holes)"/></g>
                </svg>
                <div class="scrim"></div>
                <div class="content">
                  <div class="headline">
                    <div>${mask('In')} ${mask(d.year, 'hl')}</div>
                    <div>${mask('you')} ${mask('watched')}</div>
                  </div>
                  <div class="mid">
                    <div class="count-wrap">
                      <div class="shock"></div>
                      <div class="count" role="img" aria-label="${d.movies}">${cols}</div>
                      ${bitsHtml(14)}
                    </div>
                    <div class="movies">movies</div>
                  </div>
                  <div class="bottom"${d.hours < 1 ? ' style="visibility:hidden"' : ''}>
                    <div class="time">
                      <div class="tline">${mask("That's")}</div>
                      <div class="trow"><span class="tnum">0</span><span class="tunit">${mask('hours')}</span></div>
                      <div class="tline tlast">${mask('in the dark.')}<div class="sticker">${d.days < 1 ? 'Under a day' : `${d.days} ${noun(d.days, 'day')}`} nonstop</div></div>
                    </div>
                    <div class="ui seg" role="group" aria-label="Show watch time in"><span class="seg-ind"></span><button type="button" data-unit="h" aria-pressed="true">Hours</button><button type="button" data-unit="m" aria-pressed="false">Minutes</button></div>
                  </div>
                </div>
              </div>`;
          }

          // runs before the page is fitted: the odometer fills the width, but never takes more height than its
          // section has (at 32% of a short phone it pushed the Hours/Minutes switch off the bottom)
          function fitCount(el) {
            const H = stage.clientHeight, mid = $(el, '.mid'), mv = $(el, '.movies'), count = $(el, '.count');
            const ems = String(DATA.movies).split('').map((ch) => emWidth(ch, DISPLAY) + 0.1);
            const total = ems.reduce((a, b) => a + b, 0);
            const room = (mid.clientHeight - mv.offsetHeight - parseFloat(getComputedStyle(mv).marginTop)) * 0.96 / 1.2;
            count.style.fontSize = Math.min(mid.clientWidth * 0.96 / total, H * 0.32 / 1.2, Math.max(room, H * 0.12 / 1.2)) + 'px';
            $$(el, '.col').forEach((c, k) => { c.style.width = ems[k] + 'em'; });
          }

          function buildCount(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth, H = stage.clientHeight;
            const strips = qa('.strip'), inners = qa('.strip-inner');
            const reel = q('.reel'), reelG = q('.reel-g');
            const words = qa('.headline .mi');
            const count = q('.count'), cols = qa('.col'), rds = qa('.col .rd');
            const shock = q('.shock'), bits = qa('.bit');
            const movies = splitChars(q('.movies'));
            const tlines = qa('.tline .mi'), tunit = q('.tunit .mi'), tnum = q('.tnum'), sticker = q('.sticker');
            const seg = q('.seg'), segInd = q('.seg-ind'), segBtns = qa('.seg button');
            const shakeEl = q('.shake');
            const fs = parseFloat(count.style.fontSize); // set by fitCount

            // film runs the whole slide; one dial sets its speed (and the reel's)
            const speed = { v: 4 };
            const runs = inners.map((inner, k) => gsap.fromTo(inner, { yPercent: k % 2 ? -50 : 0 }, { yPercent: k % 2 ? 0 : -50, duration: 9, ease: 'none', repeat: -1 }));
            const spin = gsap.to(reelG, { rotation: 360, svgOrigin: '50 50', duration: 7, ease: 'none', repeat: -1 });
            ctx.loops.push(...runs, spin);
            const dial = () => { runs.forEach((t) => t.timeScale(speed.v)); spin.timeScale(speed.v); };
            dial();

            gsap.set(strips, { yPercent: (k) => (k % 2 ? -130 : 130) });
            gsap.set(reel, { scale: 0, rotation: -120, transformOrigin: '50% 50%' });
            gsap.set(words, { yPercent: 115 });
            gsap.set([...tlines, tunit], { yPercent: 115 });
            gsap.set(tnum, { opacity: 0 });
            gsap.set(seg, { opacity: 0, y: W * 0.03, pointerEvents: 'none' });
            gsap.set(movies, { scale: 0, opacity: 0, yPercent: 40, rotation: () => r(-50, 50) });
            gsap.set(sticker, { scale: 0, opacity: 0 });
            gsap.set(count, { scale: 0.5, opacity: 0 });

            tl.to(strips, { yPercent: 0, duration: 1.3, ease: 'expo.out', stagger: 0.1 }, 0);
            tl.to(speed, { v: 1, duration: 2.8, ease: 'power2.out', onUpdate: dial }, 0);
            tl.to(reel, { scale: 1, rotation: 0, duration: 1.4, ease: 'expo.out' }, 0.2);
            tl.to(words, { yPercent: 0, duration: 0.75, ease: 'expo.out', stagger: 0.14 }, 0.4);

            // slot-machine digits: spin, overshoot one notch, snap back; left to right
            const S = 1.6;
            tl.to(count, { scale: 1, opacity: 1, duration: 0.6, ease: 'back.out(1.8)' }, S - 0.2);
            let F = S;
            rds.forEach((rd, k) => {
              const n = +cols[k].dataset.n, step = 100 / +cols[k].dataset.len;
              const d = 1.3 + k * 0.5;
              tl.to(rd, { yPercent: -(n + 0.3) * step, duration: d, ease: 'power3.out' }, S);
              tl.to(rd, { yPercent: -n * step, duration: 0.5, ease: 'back.out(3)' }, S + d);
              if (!REDUCE) {
                tl.fromTo(rd, { filter: 'blur(0px)' }, { filter: 'blur(6px)', duration: 0.12, ease: 'none', immediateRender: false }, S);
                tl.to(rd, { filter: 'blur(0px)', duration: d * 0.5, ease: 'power2.in' }, S + d * 0.5);
              }
              tl.fromTo(cols[k], { y: fs * 0.04 }, { y: 0, duration: 0.45, ease: 'elastic.out(1, 0.45)', immediateRender: false }, S + d);
              F = S + d;
            });

            // impact when the last digit lands
            tl.fromTo(count, { scale: 1.16 }, { scale: 1, duration: 1.1, ease: 'elastic.out(1, 0.4)', immediateRender: false }, F);
            tl.fromTo(shock, { scale: 0.15, opacity: 1 }, { scale: 2.4, opacity: 0, duration: 1, ease: 'expo.out', immediateRender: false }, F);
            tl.add(shake(shakeEl, 1.5, 0.45), F);
            tl.call(() => wrSfx(ctx, 'ticks', { dur: Math.max(0.4, F - S - 0.1) }), null, S);
            tl.call(() => wrSfx(ctx, 'thud'), null, F);
            if (!REDUCE) tl.fromTo(flash, { opacity: 0.25 }, { opacity: 0, duration: 0.4, immediateRender: false }, F);
            tl.to(speed, { v: 3, duration: 0.1, ease: 'none', onUpdate: dial }, F);
            tl.to(speed, { v: 0.45, duration: 2.2, ease: 'power3.out', onUpdate: dial }, F + 0.1);
            burstBits(tl, bits, F);

            tl.to(movies, { scale: 1, opacity: 1, yPercent: 0, rotation: 0, duration: 0.7, ease: 'back.out(2.6)', stagger: 0.06 }, F + 0.35);
            // time in the dark: hours first, the toggle flips it to minutes
            tl.to(tlines[0], { yPercent: 0, duration: 0.8, ease: 'expo.out' }, F + 1.2);
            tl.set(tnum, { opacity: 1 }, F + 1.4);
            tl.add(countTo(tnum, DATA.hours, 1.3), F + 1.4);
            tl.to(tunit, { yPercent: 0, duration: 0.8, ease: 'expo.out' }, F + 1.55);
            tl.to(tlines[1], { yPercent: 0, duration: 0.8, ease: 'expo.out' }, F + 1.8);
            tl.fromTo(sticker, { scale: 2.4, rotation: 14, opacity: 0 }, { scale: 1, rotation: -4, opacity: 1, duration: 0.55, ease: 'back.out(2.2)', immediateRender: false }, F + 2.5);
            tl.to(seg, { opacity: 1, y: 0, duration: 0.6, ease: 'back.out(2)' }, F + 3.0);
            tl.set(seg, { pointerEvents: 'auto' }, F + 3.0);
            tl.to(seg, { scale: 1.07, duration: 0.18, yoyo: true, repeat: 3, ease: 'power2.inOut' }, F + 3.6);

            let unit = 'h', shown = DATA.hours;
            const placeInd = (btn, dur) => gsap.to(segInd, { x: btn.offsetLeft, width: btn.offsetWidth, duration: dur, ease: 'expo.out' });
            placeInd(segBtns[0], 0);
            seg.addEventListener('click', (e) => {
              const b = e.target.closest('button[data-unit]');
              if (!b || b.dataset.unit === unit) return;
              unit = b.dataset.unit;
              segBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
              placeInd(b, 0.45);
              const target = unit === 'm' ? DATA.minutes : DATA.hours;
              ctx.loops.push(countTo(tnum, target, 1.1, '', shown));
              shown = target;
              ctx.loops.push(gsap.timeline()
                .to(tunit, { yPercent: -115, duration: 0.22, ease: 'power2.in' })
                .call(() => { tunit.textContent = unit === 'm' ? 'minutes' : 'hours'; })
                .fromTo(tunit, { yPercent: 115 }, { yPercent: 0, duration: 0.5, ease: 'expo.out' }));
              gsap.fromTo(tnum, { scale: 1.12 }, { scale: 1, duration: 0.7, ease: 'elastic.out(1, 0.45)', transformOrigin: '0% 70%' });
            });

            tl.call(() => {
              ctx.loops.push(
                gsap.to(count, { scale: 1.02, duration: 1.4 * B, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
                gsap.to(sticker, { rotation: -1.5, duration: 2.6 * B, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
              );
            }, null, F + 3.4);
          }

          // ---------- genres explored: every genre as a chip, yours light up ----------
          function renderExplored(d) {
            const ex = new Set(d.explored);
            const CH = [['var(--hot)', 'var(--paper)'], ['var(--deep)', 'var(--paper)'], ['var(--pop)', 'var(--ink)'], ['color-mix(in srgb, var(--hot) 55%, var(--deep))', 'var(--paper)'], ['color-mix(in srgb, var(--pop) 55%, var(--hot))', 'var(--ink)']];
            let on = 0;
            const chips = ALL_GENRES.map((g) => {
              if (!ex.has(g)) return `<span class="chip">${esc(g)}</span>`;
              const [c, t] = CH[on++ % CH.length];
              return `<span class="chip x" style="--c:${c};--t:${t}">${esc(g)}</span>`;
            }).join('');
            const never = ALL_GENRES.filter((g) => !ex.has(g));
            const list = never.length > 1 ? `${never.slice(0, -1).join(', ')} & ${never[never.length - 1]}` : (never[0] || '');
            return `
              <div class="shake">
                <div class="content">
                  <div class="headline">${mask('You explored')}</div>
                  <div class="enum"><span class="ebig">0</span><span class="eof">${mask(`of ${ALL_GENRES.length}`)}<br>${mask('genres')}</span></div>
                  <div class="chips">${chips}</div>
                  ${never.length ? `<p class="efoot">${mask('Never touched:')} ${mask(`<b>${esc(list)}</b>`)}</p>` : ''}
                </div>
              </div>`;
          }

          function buildExplored(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const head = qa('.headline .mi'), eof = qa('.eof .mi'), foot = qa('.efoot .mi');
            const big = q('.ebig'), chips = qa('.chip'), lit = qa('.chip.x'), shakeEl = q('.shake');
            const order = lit.map((c, k) => [c, (k * 7) % lit.length]).sort((a, b) => a[1] - b[1]).map(([c]) => c);

            gsap.set([...head, ...eof, ...foot], { yPercent: 115 });
            gsap.set(chips, { opacity: 0, scale: 0.6 });
            gsap.set(big, { opacity: 0, scale: 0.6 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out' }, 0.3);
            tl.to(big, { opacity: 1, scale: 1, duration: 0.6, ease: 'back.out(2)' }, 0.7);
            tl.to(eof, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.12 }, 0.85);
            tl.to(chips, { opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(2)', stagger: { each: 0.03, from: 'random' } }, 1.2);

            // each genre you watched lights up and the counter ticks with it
            const L0 = 2.3, STEP = 0.17;
            order.forEach((c, i) => {
              const t = L0 + i * STEP;
              tl.call(() => { c.classList.add('on'); big.textContent = String(i + 1); }, null, t);
              tl.fromTo(c, { scale: 1.35 }, { scale: 1, duration: 0.45, ease: 'back.out(3)', immediateRender: false }, t);
            });
            const E = L0 + order.length * STEP + 0.1;
            tl.fromTo(big, { scale: 1.2 }, { scale: 1, duration: 0.9, ease: 'elastic.out(1, 0.4)', immediateRender: false }, E);
            tl.add(shake(shakeEl, 0.8, 0.3), E);
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.15 }, E + 0.8);
            tl.call(() => ctx.loops.push(gsap.to(big, { scale: 1.03, duration: 1.4 * B, yoyo: true, repeat: -1, ease: 'sine.inOut' })), null, E + 1.6);
          }

          // ---------- top genres: bubbles sized by how often you watched them ----------
          function packBubbles(rs, w, h, gap) {
            const ps = rs.map((r0, i) => {
              const a = i * 2.39996, d = i === 0 ? 0 : Math.sqrt(i) * Math.min(w, h) * 0.2;
              return { x: w / 2 + Math.cos(a) * d, y: h / 2 + Math.sin(a) * d, r: r0 };
            });
            const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
            for (let it = 0; it < 300; it++) {
              ps.forEach((p) => { p.x += (w / 2 - p.x) * 0.015; p.y += (h / 2 - p.y) * 0.015; });
              for (let i = 0; i < ps.length; i++) {
                for (let j = i + 1; j < ps.length; j++) {
                  const a = ps[i], b = ps[j];
                  let dx = b.x - a.x, dy = b.y - a.y;
                  const d = Math.hypot(dx, dy) || 0.01, min = a.r + b.r + gap;
                  if (d < min) {
                    const push = (min - d) / 2;
                    dx /= d; dy /= d;
                    a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push;
                  }
                }
              }
              ps.forEach((p) => { p.x = clamp(p.x, p.r, w - p.r); p.y = clamp(p.y, p.r, h - p.r); });
            }
            return ps;
          }

          // the closing line is a count, a meter with one slot per genre, and the genres you never touched as dashed chips
          function renderGenres(d) {
            const ex = new Set(d.explored), never = ALL_GENRES.filter((g) => !ex.has(g)), n = d.explored.length;
            return `
              <div class="shake">
                <div class="content">
                  <div class="headline"><div>${mask('The genres')}</div><div>${mask('you lived in')}</div></div>
                  <div class="bz"></div>
                  <div class="gex">
                    <div class="gex-top"><b class="gex-n" data-n="${n}">0</b><span class="gex-lab">of ${ALL_GENRES.length} genres<br>explored</span></div>
                    <div class="gex-pips">${ALL_GENRES.map((_, k) => (k < n ? '<i class="on"><b></b></i>' : '<i></i>')).join('')}</div>
                    ${never.length ? `<div class="gex-never"><span class="gex-nl">Never touched</span>${never.map((g) => `<span class="gex-chip">${esc(genreLabel(g))}</span>`).join('')}</div>` : ''}
                  </div>
                </div>
              </div>
              ${top10Btn()}`;
          }

          function buildGenres(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const G = DATA.genres.slice(0, 5), max = G[0][1];
            const bz = q('.bz'), bw = bz.clientWidth, bh = bz.clientHeight;
            const bzTop = bz.getBoundingClientRect().top - stage.getBoundingClientRect().top;
            const sumRel = G.reduce((a, [, n]) => a + n / max, 0);
            const R = Math.min(Math.sqrt(0.55 * bw * bh / (Math.PI * sumRel)), bw * 0.3, bh * 0.3);
            const rs = G.map(([, n]) => R * Math.sqrt(n / max));
            const ps = packBubbles(rs, bw, bh, bw * 0.015);
            const COLORS = ['var(--hot)', 'var(--deep)', 'var(--ink)', 'color-mix(in srgb, var(--hot) 55%, var(--ink))', 'color-mix(in srgb, var(--deep) 60%, var(--ink))', 'color-mix(in srgb, var(--hot) 40%, var(--deep))', 'color-mix(in srgb, var(--ink) 70%, var(--deep))'];
            bz.innerHTML = G.map(([name, n], k) => {
              const rr = rs[k], p = ps[k];
              // measure the real word, then size it so it sits inside the circle with room to spare
              const nameFs = Math.min(rr * 0.27, (rr * 1.45) / (textWidth(name.toUpperCase(), `900 100px ${WIDE}`) / 100));
              const pillFs = Math.max(rr * 0.12, W * 0.022);
              // big number = share of your movies, with the raw count underneath
              const subFs = Math.max(rr * 0.12, W * 0.022);
              return `<div class="bub" style="left:${p.x - rr}px;top:${p.y - rr}px;width:${2 * rr}px;height:${2 * rr}px;--c:${COLORS[k % COLORS.length]}"><span class="brank" style="font-size:${pillFs}px">#${k + 1}</span><span class="bnum" style="font-size:${rr * 0.4}px" data-n="${Math.round(n / DATA.movies * 100)}">0%</span><span class="bname" style="font-size:${nameFs}px">${esc(name)}</span><span class="bsub" style="font-size:${subFs}px">${n} ${noun(n, 'movie')}</span></div>`;
            }).join('');
            const bubs = qa('.bub'), nums = qa('.bnum'), head = qa('.headline .mi');
            const gn = q('.gex-n'), glab = q('.gex-lab'), gmeter = q('.gex-pips'), gfills = qa('.gex-pips b'), gnl = q('.gex-nl'), chips = qa('.gex-chip');
            const shakeEl = q('.shake');

            gsap.set(head, { yPercent: 115 });
            gsap.set([gn, glab, gmeter, gnl].filter(Boolean), { opacity: 0 });
            gsap.set(gfills, { scaleY: 0 });
            gsap.set(chips, { scale: 0, opacity: 0 });
            gsap.set(bubs, { y: (k) => -(bzTop + ps[k].y + rs[k] + stage.clientHeight * 0.05), rotation: () => r(-25, 25) });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);

            // smallest first, each dropping in and bouncing to a stop; #1 lands last and shoves the rest
            const D0 = 1.3, STEP = 0.34, n = bubs.length;
            for (let j = 0; j < n - 1; j++) {
              const k = n - 1 - j, t = D0 + j * STEP;
              tl.to(bubs[k], { y: 0, rotation: 0, duration: 1.1, ease: 'bounce.out' }, t);
              tl.call(() => wrSfx(ctx, 'pop'), null, t + 0.4);
              tl.add(countTo(nums[k], +nums[k].dataset.n, 0.9, '%'), t + 0.45);
            }
            const T1 = D0 + (n - 1) * STEP + 0.6, HIT = T1 + 0.44;
            tl.to(bubs[0], { y: 0, rotation: 0, duration: 1.2, ease: 'bounce.out' }, T1);
            tl.add(shake(shakeEl, 1.1, 0.35), HIT);
            tl.call(() => wrSfx(ctx, 'thud'), null, HIT);
            tl.fromTo(bubs[0], { scale: 1 }, { scale: 1.07, duration: 0.14, yoyo: true, repeat: 1, ease: 'power2.out', immediateRender: false }, HIT);
            bubs.slice(1).forEach((b, i) => {
              const p = ps[i + 1], p0 = ps[0];
              const dx = p.x - p0.x, dy = p.y - p0.y, d = Math.hypot(dx, dy) || 1;
              tl.to(b, { xPercent: (dx / d) * 9, yPercent: (dy / d) * 9, duration: 0.14, ease: 'power2.out', yoyo: true, repeat: 1 }, HIT);
            });
            tl.add(countTo(nums[0], +nums[0].dataset.n, 1.1, '%'), HIT);
            // how many genres you got to: the count ticks up as the meter fills, then the ones you skipped pop in
            const F = HIT + 1.1;
            tl.to([gn, glab, gmeter], { opacity: 1, duration: 0.4 }, F);
            tl.add(countTo(gn, +gn.dataset.n, 0.9), F);
            tl.to(gfills, { scaleY: 1, duration: 0.25, ease: 'back.out(3)', stagger: 0.06 }, F + 0.1);
            if (gnl) tl.to(gnl, { opacity: 1, duration: 0.4 }, F + 1.05);
            tl.to(chips, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(2.4)', stagger: 0.1 }, F + 1.15);
            showTop10Button(ctx, F + 1.9, { title: 'Your top 10 genres', kind: 'genres', rows: DATA.genres.slice(0, 10), total: DATA.movies });

            tl.call(() => {
              bubs.forEach((b, k) => ctx.loops.push(gsap.to(b, { y: -rs[k] * 0.07, duration: r(2.2, 3.4), delay: r(0, 0.8), yoyo: true, repeat: -1, ease: 'sine.inOut' })));
            }, null, HIT + 2);
          }

          // ---------- genres by score: the genres you actually rated highest, measured from your own average ----------
          // Follows straight on from the genre bubbles (same subject, so no prep page in between).
          const GENRE_MIN = 3; // a genre needs at least this many movies before its average counts
          const GENRE_SHORT = { 'Science Fiction': 'Sci-Fi' };
          const genreLabel = (g) => GENRE_SHORT[g] || g;
          function genreScoreRows(d) {
            return d.genres
              .filter(([g, n]) => n >= GENRE_MIN && d.genreAvg[g] != null)
              .map(([g, n]) => ({ g, n, v: d.genreAvg[g] }))
              .sort((a, b) => b.v - a.v)
              .slice(0, 10);
          }

          function renderGenreScores(d) {
            const rows = genreScoreRows(d), best = rows[0], most = d.genres[0][0], avg = d.avgOverall;
            const vals = [...rows.map((row) => row.v), avg];
            const lo = Math.floor((Math.min(...vals) - 3) / 5) * 5, hi = Math.ceil((Math.max(...vals) + 3) / 5) * 5;
            const x = (v) => (v - lo) / (hi - lo) * 100;
            const ax = x(avg);
            const foot = most === best.g
              ? `${mask(`<b>${esc(genreLabel(most))}</b> got the most screen time`)} ${mask('and the best scores.')}`
              : `${mask(`<b>${esc(genreLabel(most))}</b> got the most screen time.`)} ${mask(`<b>${esc(genreLabel(best.g))}</b> got the best scores.`)}`;
            return `
              <div class="shake">
                <div class="content">
                  <div class="headline"><div>${mask('Your highest')}</div><div>${mask('rated genre')}</div></div>
                  <div class="gpeak"><span class="gp-name">${esc(genreLabel(best.g))}</span><span class="gp-n">${best.v.toFixed(1)} average<small>across ${best.n} movies</small></span></div>
                  <div class="gchart" style="--ax:${ax.toFixed(2)}%">
                    <div class="grow ghead"><span></span><div class="gplot"><span class="gavg">Your average ${avg.toFixed(1)}</span></div><span></span></div>
                    ${rows.map((row, i) => {
                      const vx = x(row.v), up = row.v >= avg;
                      return `<div class="grow ${up ? 'up' : 'down'}${i === 0 ? ' best' : ''}"><span class="gname" data-fit="1" data-fit-group="gs">${esc(genreLabel(row.g))}</span><div class="gplot"><i class="gline"></i><i class="gstem" style="left:${Math.min(vx, ax).toFixed(2)}%;width:${Math.abs(vx - ax).toFixed(2)}%"></i><i class="gdot" data-x="${vx.toFixed(2)}"></i></div><b class="gval" data-v="${row.v}">0.0</b></div>`;
                    }).join('')}
                  </div>
                  <p class="gfoot">${foot}</p>
                </div>
              </div>`;
          }

          function buildGenreScores(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), foot = qa('.gfoot .mi');
            const name = q('.gp-name'), sub = q('.gp-n'), avgLab = q('.gavg');
            const rows = qa('.grow:not(.ghead)'), lines = qa('.gline'), names = rows.map((row) => $(row, '.gname'));
            const stems = qa('.gstem'), dots = qa('.gdot'), vals = qa('.gval'), bestDot = q('.grow.best .gdot');
            const shakeEl = q('.shake');
            const ax = q('.gchart').style.getPropertyValue('--ax').trim();
            fitText(name, name.textContent.toUpperCase(), DISPLAY, W * 0.18, q('.content').clientWidth * 0.6);

            gsap.set([...head, ...foot], { yPercent: 115 });
            gsap.set([name, sub, avgLab, ...names, ...vals], { opacity: 0 });
            gsap.set(lines, { scaleY: 0 });
            stems.forEach((s, k) => gsap.set(s, { scaleX: 0, transformOrigin: rows[k].classList.contains('up') ? '0% 50%' : '100% 50%' }));
            gsap.set(dots, { left: ax, scale: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            // your own average drops in first: it's the line every genre is measured from
            tl.to(lines, { scaleY: 1, duration: 0.6, ease: 'power2.out', stagger: 0.04 }, 0.8);
            tl.to(avgLab, { opacity: 1, duration: 0.5 }, 1.0);
            tl.to(names, { opacity: 1, duration: 0.4, stagger: 0.05 }, 1.1);
            // each dot slides out from your average to the genre's score: right = above your norm, left = below
            rows.forEach((row, k) => {
              const t = 1.5 + k * 0.13;
              tl.to(dots[k], { scale: 1, duration: 0.3, ease: 'back.out(2)' }, t);
              tl.to(dots[k], { left: dots[k].dataset.x + '%', duration: 0.8, ease: 'expo.out' }, t + 0.1);
              tl.to(stems[k], { scaleX: 1, duration: 0.8, ease: 'expo.out' }, t + 0.1);
              tl.set(vals[k], { opacity: 1 }, t + 0.15);
              tl.add(countDec(vals[k], +vals[k].dataset.v, 0.8), t + 0.15);
            });
            const PK = 1.5 + rows.length * 0.13 + 0.7;
            if (bestDot) tl.fromTo(bestDot, { scale: 1 }, { scale: 1.5, duration: 0.2, yoyo: true, repeat: 1, ease: 'power2.out', immediateRender: false }, PK);
            tl.fromTo(name, { opacity: 0, scale: 1.7, rotation: -6 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(2.2)', immediateRender: false }, PK);
            tl.add(shake(shakeEl, 0.8, 0.3), PK + 0.15);
            tl.to(sub, { opacity: 1, duration: 0.5 }, PK + 0.45);
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.15 }, PK + 1.2);
            if (bestDot) tl.call(() => ctx.loops.push(gsap.to(bestDot, { scale: 1.2, duration: 0.9 * B, yoyo: true, repeat: -1, ease: 'sine.inOut' })), null, PK + 2);
          }

          // ---------- movie personality: a card dealt face down, then flipped ----------
          const EMBLEMS = {
            repeat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 3.5v4.5H9"/><path class="tri" d="M10 8.8 15.2 12 10 15.2Z"/></svg>',
            explorer: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path class="tri" d="M16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9Z"/></svg>',
            critic: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m21 21-5.6-5.6"/></svg>',
            hype: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11v3a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1Z"/><path d="M16 8.5a5 5 0 0 1 0 7"/><path d="M19 5.5a9 9 0 0 1 0 13"/></svg>',
            time: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 22h14M5 2h14"/><path d="M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22"/><path d="M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2"/></svg>',
            frontrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2M13 17v2M13 11v2"/></svg>',
            binger: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>',
            specialist: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5.5"/><circle class="tri" cx="12" cy="12" r="1.8"/></svg>',
            reel: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="7" r="2"/><circle cx="12" cy="17" r="2"/><circle cx="7" cy="12" r="2"/><circle cx="17" cy="12" r="2"/></svg>',
            share: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.3 13.4 7.4 4.2M15.7 6.4 8.3 10.6"/></svg>',
            star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="tri" d="m12 2.8 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/></svg>',
          };

          // One personality per person, earned by one clear habit. Each has a trigger; the margin is how far past it you are
          // (40% rewatches vs a 25% bar = 1.6). The biggest margin wins, ties go to list order. The card shows ONLY the
          // stats that earned it, nothing else.
          function personaPick(d) {
            const h = d.habits, tot = d.movies;
            const g0 = d.genres[0] || ['', 0]; // no genre on any movie → no Specialist, and no "top genre" receipt
            const topShare = g0[1] / tot * 100;
            const pre2000 = d.decades.filter(([l]) => +l.slice(0, 4) < 2000).reduce((a, [, n]) => a + n, 0) / tot * 100;
            const theaterPct = d.theater / tot * 100;
            const newPct = h.newReleases / tot * 100;
            const avgRun = d.minutes / tot;
            const favDec = d.decades.length ? d.decades.reduce((a, b) => (b[1] > a[1] ? b : a))[0] : ''; // no release years → no Time Traveler
            const fullDec = (l) => (l.length > 3 ? l : (/^[0-2]/.test(l) ? '20' : '19') + l);
            const night = d.weekdays.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
            const P = [
              { name: 'The Rewinder', emblem: 'repeat', line: 'You know what you love, and you love it again.', margin: h.rewatchPct / 25,
                receipts: [[`${h.rewatchPct}%`, 'of your watches were rewatches'], ...(h.mostRewatched.times > 1 ? [[`${h.mostRewatched.times}×`, `${h.mostRewatched.title}, your most-rewatched`]] : [])] },
              { name: 'The Explorer', emblem: 'explorer', line: 'No genre was safe. You went everywhere this year.', margin: d.explored.length >= 14 && topShare <= 25 ? d.explored.length / 14 : 0,
                receipts: [[`${d.explored.length}/${ALL_GENRES.length}`, 'genres explored'], [`${d.decades.length}`, 'decades covered']] },
              { name: 'The Specialist', emblem: 'specialist', line: 'You found your lane and you stayed in it.', margin: topShare / 40,
                receipts: [[`${Math.round(topShare)}%`, `of your movies were ${g0[0]}`], [`${g0[1]}`, `${g0[0]} ${noun(g0[1], 'movie')} this year`]] },
              { name: 'Front Row', emblem: 'frontrow', line: 'Big screen, big sound, best seat in the house.', margin: theaterPct / 20,
                receipts: [[`${d.theater}`, `${noun(d.theater, 'trip')} to the theater`], [`${Math.round(theaterPct)}%`, 'of your movies on the big screen'], ...(h.theaterMonth ? [[h.theaterMonth, 'your busiest theater month']] : [])] },
              { name: 'The Time Traveler', emblem: 'time', line: "New releases can wait. You'd rather go back.", margin: favDec ? pre2000 / 40 : 0,
                receipts: [[`${Math.round(pre2000)}%`, 'of your movies came out before 2000'], [`${d.oldest.year}`, `${d.oldest.title}, your oldest`], [fullDec(favDec), 'your favorite decade']] },
              { name: 'Opening Night', emblem: 'hype', line: "If it just came out, you've already seen it.", margin: newPct / 40,
                receipts: [[`${h.newReleases}`, `${noun(h.newReleases, 'movie')} from ${d.year - 1} or ${d.year}`], [`${Math.round(newPct)}%`, 'of everything you watched']] },
              { name: 'The Marathoner', emblem: 'binger', line: 'One more? Always one more.', margin: Math.max(d.streak / 7, h.bigDays / 5),
                receipts: [[`${d.streak}`, `${noun(d.streak, 'day')} in a row, your longest streak`], ...(d.bigDay.n > 1 ? [[`${d.bigDay.n}`, `movies on ${fmtDate(d.bigDay.date)}, your record`]] : []), ...(h.bigDays > 0 ? [[`${h.bigDays}`, `${noun(h.bigDays, 'day')} with 3+ movies`]] : [])] },
              { name: 'The Epic Seeker', emblem: 'reel', line: 'Short movies need not apply.', margin: avgRun / 135,
                receipts: [[fmtRuntime(Math.round(avgRun)), 'your average runtime'], [fmtRuntime(h.longest.runtime), `${h.longest.title}, your longest`], ...(h.over3h > 0 ? [[`${h.over3h}`, `${noun(h.over3h, 'movie')} over 3 hours`]] : [])] },
              { name: 'The Tastemaker', emblem: 'share', line: 'Your friends watch what you tell them to.', margin: h.recsSent >= 10 && h.recsWatched >= 3 ? Math.min(h.recsSent / 10, h.recsWatched / 3) : 0,
                receipts: [[`${h.recsSent}`, 'movies you recommended'], [`${h.recsWatched}`, 'of them watched by friends']] },
            ];
            const won = P.filter((p) => p.margin >= 1).sort((a, b) => b.margin - a.margin)[0];
            return won || { name: 'The All-Rounder', emblem: 'star', line: 'A little bit of everything, all year long.',
              receipts: [[`${tot}`, `${noun(tot, 'movie')} this year`], ...(g0[0] ? [[g0[0], 'your top genre']] : []), [DAY_NAMES[night], 'your movie night']] };
          }

          function renderPersona(d) {
            const p = personaPick(d);
            return `
              <div class="shake">
                <div class="rays"></div>
                <div class="content">
                  <div class="label">Your movie personality</div>
                  <div class="cz">
                    <div class="card">
                      <div class="face back"><img class="cb" src="assets/wrapped/logo-mark.png" alt=""></div>
                      <div class="face front">
                        <div class="emb">${EMBLEMS[p.emblem] || ''}</div>
                        <div class="pname" data-fit="2">${p.name.split(' ').map((w) => mask(esc(w))).join(' ')}</div>
                        <p class="pline">${esc(p.line)}</p>
                        <div class="receipts">
                          <div class="rc-lab">How you earned it</div>
                          ${p.receipts.map(([v, l]) => `<div class="rcp"><b data-fit="1">${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>`;
          }

          function buildPersona(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const H = stage.clientHeight, W = stage.clientWidth;
            const card = q('.card'), rays = q('.rays'), emb = q('.emb'), embSvg = q('.emb svg');
            const label = splitChars(q('.label'));
            const words = qa('.pname .mi'), line = q('.pline'), rlab = q('.rc-lab'), rows = qa('.rcp');
            const shakeEl = q('.shake');

            gsap.set(label, { opacity: 0, yPercent: 90 });
            gsap.set(card, { y: H * 0.8, rotationY: 900, scale: 0.7 });
            gsap.set(emb, { scale: 0 });
            gsap.set(words, { yPercent: 115 });
            gsap.set([line, rlab], { opacity: 0, y: 10 });
            gsap.set(rows, { opacity: 0, x: -W * 0.03 });

            tl.to(label, { opacity: 1, yPercent: 0, duration: 0.5, ease: 'power3.out', stagger: 0.02 }, 0.3);
            // dealt face down, spinning in
            tl.to(card, { y: 0, rotationY: 180, scale: 1, duration: 1.5, ease: 'power3.out' }, 0.6);
            tl.call(() => wrSfx(ctx, 'scan', { dur: 1.7 }), null, 0.6);
            // a beat of suspense, then the flip
            const FL = 2.4;
            tl.to(card, { rotationY: 0, duration: 0.9, ease: 'back.out(1.3)' }, FL);
            tl.fromTo(card, { scale: 1 }, { scale: 1.06, duration: 0.3, yoyo: true, repeat: 1, ease: 'power2.out', immediateRender: false }, FL);
            tl.fromTo(rays, { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1, duration: 1.3, ease: 'expo.out', immediateRender: false }, FL + 0.2);
            tl.add(shake(shakeEl, 1.1, 0.35), FL + 0.45);
            tl.call(() => { wrSfx(ctx, 'chime'); if (wrAudio) wrAudio.duck(0.35, 1.2); }, null, FL + 0.45);
            if (!REDUCE) tl.fromTo(flash, { opacity: 0.25 }, { opacity: 0, duration: 0.45, immediateRender: false }, FL + 0.45);
            tl.fromTo(emb, { scale: 0, rotation: -180 }, { scale: 1, rotation: 0, duration: 0.8, ease: 'back.out(2.2)', immediateRender: false }, FL + 0.7);
            tl.to(words, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.12 }, FL + 1.0);
            tl.to(line, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out' }, FL + 1.6);
            tl.to(rlab, { opacity: 1, y: 0, duration: 0.5 }, FL + 2.1);
            tl.to(rows, { opacity: 1, x: 0, duration: 0.5, ease: 'power3.out', stagger: 0.3 }, FL + 2.3);

            tl.call(() => {
              ctx.loops.push(
                gsap.to(card, { rotationY: 5, y: -H * 0.006, duration: 2.6, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
                gsap.to(rays, { rotation: '+=360', duration: 60, repeat: -1, ease: 'none' }),
                embSvg && gsap.to(embSvg, { rotation: -360, transformOrigin: '50% 50%', duration: 8, repeat: -1, ease: 'none' }),
              );
            }, null, FL + 3.6);
          }

          // ---------- slides 4-8: one page per movie, #5 up to #1 ----------
          function renderMovie(d, k) {
            const m = d.top[k], rank = k + 1, isOne = k === 0;
            const best = standout(m.subs);
            return `
              <div class="shake">
                <img class="amb" src="${esc(m.poster)}" alt="">
                <div class="shade"></div>
                ${isOne ? '<div class="beam"></div>' : ''}
                <div class="content">
                  <div class="label">Your #${rank} movie of ${d.year}</div>
                  <div class="pstage">
                    <div class="pw">
                      ${isOne ? '<div class="rays"></div>' : ''}
                      <div class="big ${rank % 2 ? 'left' : 'right'}" aria-hidden="true">${rank}</div>
                      <img class="poster" src="${esc(m.poster)}" alt="${esc(m.title)} poster">
                      ${isOne ? bitsHtml(14) : ''}
                    </div>
                  </div>
                  <div class="info">
                    <div class="mtitle" data-fit="3">${esc(m.title)}</div>
                    <div class="mmeta">${joinDot(m.year, m.director ? `Directed by ${esc(m.director)}` : '')}</div>
                    <div class="stats">
                      <span class="score">0%</span>
                      <span class="tier ${m.tier.toLowerCase()}">${esc(m.tier)}-Tier</span>
                      <span class="standout" data-fit="1">Top marks <em>${esc(best.label)}</em><b>${best.score}%</b></span>
                    </div>
                    <div class="watched">Watched ${fmtDate(m.watched)}</div>
                  </div>
                </div>
              </div>`;
          }

          // the poster is as big as the room the page leaves it: on a short phone a fixed width made it taller
          // than its slot and it pressed into the title (0.94 leaves room for its tilt and float)
          function fitMovie(el) {
            const ps = $(el, '.pstage'), pw = $(el, '.pw');
            if (!ps || !pw) return;
            const W = stage.clientWidth;
            const w = Math.round(Math.max(W * 0.3, Math.min(W * 0.54, ps.clientHeight * 2 / 3 * 0.94)));
            pw.style.width = w + 'px';
            const big = $(el, '.big'); // the giant rank number keeps its size against the poster (84cqw to 54cqw)
            if (big) big.style.fontSize = (w * 84 / 54).toFixed(1) + 'px';
          }

          function buildMovie(ctx, k, opts = {}) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s);
            const W = stage.clientWidth;
            const T = opts.at || 0; // everything shifts by this, so the wall test can run first
            const m = DATA.top[k], rank = k + 1, isOne = k === 0;
            const dir = rank % 2 ? -1 : 1; // which side the giant number comes from
            const amb = q('.amb'), big = q('.big'), poster = q('.poster');
            const label = splitChars(q('.label'));
            const title = q('.mtitle'), meta = q('.mmeta'), score = q('.score'), tier = q('.stats .tier');
            const best = q('.standout'), watched = q('.watched');
            const beam = q('.beam'), rays = q('.rays'), bits = $$(el, '.bit');
            const shakeEl = q('.shake');

            gsap.set(amb, { opacity: 0, scale: 1.3 });
            gsap.set(label, { opacity: 0, yPercent: 90 });
            gsap.set(big, { opacity: 0, xPercent: dir * 45, rotation: dir * 12, scale: 1.25 });
            if (opts.fromWall) gsap.set(poster, { opacity: 0, rotation: dir * -2.5 }); // the wall's flying poster lands here
            else gsap.set(poster, { rotationY: -dir * 95, scale: 1.2, opacity: 0 });
            gsap.set(title, { clipPath: 'inset(0% 100% 0% 0%)' });
            gsap.set([meta, best, watched], { opacity: 0, y: W * 0.025 });
            gsap.set([tier, score], { opacity: 0 });

            // after the poster wall the page has less time left (10 s total), so the reveal runs at 0.65x spacing
            const S = opts.fromWall ? 0.65 : 1, at = (x) => T + x * S;
            tl.to(amb, { opacity: 1, scale: 1.12, duration: 2.4, ease: 'power2.out' }, T);
            tl.to(label, { opacity: 1, yPercent: 0, duration: 0.5, ease: 'power3.out', stagger: 0.02 }, at(0.3));
            tl.to(big, { opacity: 1, xPercent: 0, rotation: 0, scale: 1, duration: 0.95, ease: 'back.out(1.5)' }, at(0.7));
            if (!opts.fromWall) tl.to(poster, { rotationY: 0, rotation: dir * -2.5, scale: 1, opacity: 1, duration: 1.15, ease: 'back.out(1.3)' }, at(1.1));
            const P = at(1.75); // the moment the poster has landed (no screen shake here: it fought the big poster zoom)
            if (isOne) {
              tl.fromTo(beam, { opacity: 0 }, { opacity: 1, duration: 1.2, ease: 'power2.out', immediateRender: false }, at(0.4));
              tl.fromTo(rays, { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1, duration: 1.3, ease: 'expo.out', immediateRender: false }, at(1.1));
              if (!REDUCE) tl.fromTo(flash, { opacity: 0.28 }, { opacity: 0, duration: 0.45, immediateRender: false }, P);
              burstBits(tl, bits, P);
            }
            tl.to(title, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1, ease: 'expo.out' }, at(2.3));
            tl.to(meta, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out' }, at(2.8));
            tl.set(score, { opacity: 1 }, at(3.3));
            tl.add(countTo(score, m.score, 1.2 * S, '%'), at(3.3));
            tl.fromTo(tier, { scale: 2, rotation: -14 }, { scale: 1, rotation: -3, opacity: 1, duration: 0.55, ease: 'back.out(2.4)', immediateRender: false }, at(4.4));
            tl.to(best, { opacity: 1, y: 0, duration: 0.6, ease: 'back.out(2)' }, at(4.8));
            tl.to(watched, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out' }, at(5.2));

            tl.call(() => {
              ctx.loops.push(
                gsap.to(poster, { y: -W * 0.012, duration: 2.2, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
                gsap.to(amb, { scale: 1.04, duration: 8, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
              );
              if (isOne) {
                ctx.loops.push(
                  gsap.to(rays, { rotation: '+=360', duration: 60, repeat: -1, ease: 'none' }),
                  gsap.fromTo(beam, { rotation: -4 }, { rotation: 4, duration: 4.5, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
                );
              }
            }, null, at(5.8));
          }

          // ---------- TEST: a spotlight roams a wall of your posters, then lands on the movie ----------
          function renderWallMovie(d, k) {
            return `${renderMovie(d, k)}
              <div class="wall">
                <div class="wbg"></div>
                <div class="wgrid"></div>
                <div class="wshade"></div>
                <div class="wbeam"></div>
                <div class="wlabel label">Finding your #${k + 1}…</div>
                <img class="wfly" src="${esc(d.top[k].poster)}" alt="">
              </div>`;
          }

          // which cells the light passes through on each wall (col, row offset from the middle row)
          const WALL_PLANS = {
            2: { start: [5, -2], via: [[1, -1], [4, 2]], target: [2, 0] },
            1: { start: [1, 2], via: [[4, -2], [1, 0]], target: [4, 1] },
            0: { start: [4, -2], via: [[1, 2], [5, 1]], target: [3, -1] },
          };

          function buildWallMovie(ctx, k) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth, H = stage.clientHeight;
            const m = DATA.top[k], plan = WALL_PLANS[k] || WALL_PLANS[2];
            const tilt = ((k + 1) % 2 ? -1 : 1) * -2.5;
            const grid = q('.wgrid'), shade = q('.wshade'), beam = q('.wbeam'), wbg = q('.wbg'), fly = q('.wfly'), wall = q('.wall');
            const moviePoster = q('.pw .poster');

            // where the poster sits on the movie page underneath, measured before anything moves it
            const sr = stage.getBoundingClientRect(), pr = moviePoster.getBoundingClientRect();
            const dest = { x: pr.left - sr.left + pr.width / 2, y: pr.top - sr.top + pr.height / 2, w: pr.width };

            // the wall: a grid a little wider than the screen, filled with the posters of what you watched
            const cols = 6, colW = W / 5.4, pw = colW * 0.86, ph = pw * 1.5, rowH = colW * 1.42;
            const rows = Math.ceil(H / rowH) + 1, midRow = Math.floor(rows / 2);
            const rowOf = (off) => Math.max(1, Math.min(rows - 2, midRow + off));
            const tc = plan.target[0], tr = rowOf(plan.target[1]);
            const pool = WALL.filter((p) => p !== m.wall);
            const cells = [];
            let n = 0;
            for (let rr = 0; rr < rows; rr++) {
              for (let c = 0; c < cols; c++) {
                const isT = c === tc && rr === tr;
                cells.push({ c, r: rr, isT, cx: W / 2 + (c - (cols - 1) / 2) * colW, cy: H / 2 + (rr - (rows - 1) / 2) * rowH, src: isT ? m.poster : pool[(n++ * 11) % pool.length] });
              }
            }
            grid.innerHTML = cells.map((c) => `<img class="wp" src="${esc(c.src)}" alt="" style="width:${pw}px;height:${ph}px">`).join('');
            const imgs = qa('.wp');
            const tIdx = cells.findIndex((c) => c.isT), target = cells[tIdx];

            // dock-style magnifier: the poster under the light swells, its neighbours get pushed out of the way
            const M = 2.15, sigS = colW * 0.62, sigD = colW * 0.95, A = colW * 0.85, BR = colW * 0.75;
            const sp = { x: 0, y: 0 }, magP = { v: 0 };
            let flying = false;
            shade.style.setProperty('--sr', colW * 1.05 + 'px');
            function layoutWall() {
              shade.style.setProperty('--sx', sp.x + 'px');
              shade.style.setProperty('--sy', sp.y + 'px');
              beam.style.clipPath = `polygon(${W / 2 - W * 0.03}px -2px, ${W / 2 + W * 0.03}px -2px, ${sp.x + BR}px ${sp.y}px, ${sp.x - BR}px ${sp.y}px)`;
              cells.forEach((c, i) => {
                if (flying && i === tIdx) return;
                const dx = c.cx - sp.x, dy = c.cy - sp.y, d = Math.hypot(dx, dy) || 0.001;
                const s = 1 + (M - 1) * Math.exp(-(d * d) / (2 * sigS * sigS)) * magP.v;
                const push = A * (d / sigD) * Math.exp(-(d * d) / (2 * sigD * sigD)) * magP.v;
                imgs[i].style.transform = `translate(${c.cx + (dx / d) * push - pw / 2}px, ${c.cy + (dy / d) * push - ph / 2}px) scale(${s})`;
                imgs[i].style.zIndex = String(Math.round(s * 100));
              });
            }

            // one continuous glide: a smooth curve through a few posters, paced by distance, easing into the answer
            const cellAt = ([c, off]) => cells.find((x) => x.c === c && x.r === rowOf(off));
            const path = [plan.start, ...plan.via, plan.target].map(cellAt);
            const lens = path.slice(1).map((p, i) => Math.hypot(p.cx - path[i].cx, p.cy - path[i].cy));
            const total = lens.reduce((a, b) => a + b, 0);
            const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
            const along = (u) => {
              let dist = u * total, i = 0;
              while (i < lens.length - 1 && dist > lens[i]) { dist -= lens[i]; i++; }
              const t = lens[i] ? Math.min(1, dist / lens[i]) : 1;
              const P = (j) => path[Math.max(0, Math.min(path.length - 1, j))];
              return { x: cr(P(i - 1).cx, P(i).cx, P(i + 1).cx, P(i + 2).cx, t), y: cr(P(i - 1).cy, P(i).cy, P(i + 1).cy, P(i + 2).cy, t) };
            };
            sp.x = path[0].cx;
            sp.y = path[0].cy;
            layoutWall();

            const GLIDE = 0.9, GLIDE_DUR = 2.0, LOCK = GLIDE + GLIDE_DUR, FLY = LOCK + 0.35, FLY_DUR = 0.85;
            buildMovie(ctx, k, { at: FLY + 0.3, fromWall: true });

            const wl = splitChars(q('.wlabel'));
            gsap.set(imgs, { opacity: 0 });
            gsap.set(wl, { opacity: 0, yPercent: 90 });
            tl.to(imgs, { opacity: 1, duration: 0.4, stagger: { each: 0.008, from: 'center', grid: [rows, cols] } }, 0.1);
            tl.to(wl, { opacity: 1, yPercent: 0, duration: 0.5, ease: 'power3.out', stagger: 0.02 }, 0.3);
            tl.to([shade, beam], { opacity: 1, duration: 0.5 }, 0.6);
            tl.to(magP, { v: 1, duration: 0.6, ease: 'power2.out', onUpdate: layoutWall }, 0.6);
            const pp = { u: 0 };
            // one click per poster the light passes over, even one it only brushes on the way past: a poster clicks
            // when the light comes within 0.8 of a column of it (it's visibly swelling by then, about half way),
            // and can click again only after the light has moved away from it. The first click is the light coming
            // up on its starting poster. Times come from the glide's own ease, so each click lands with its swell.
            const R_IN = colW * 0.8, R_OUT = colW * 0.95;
            const near = (c, x, y) => Math.hypot(c.cx - x, c.cy - y);
            const inside = new Set(cells.map((c, i) => (near(c, path[0].cx, path[0].cy) < R_IN ? i : -1)).filter((i) => i >= 0));
            const clicks = [0.6];
            for (let i = 1, N = 400; i <= N; i++) {
              const x = i / N, p = along(-(Math.cos(Math.PI * x) - 1) / 2), at = GLIDE + x * GLIDE_DUR;
              cells.forEach((c, ci) => {
                const dd = near(c, p.x, p.y);
                if (!inside.has(ci) && dd < R_IN) {
                  inside.add(ci);
                  clicks.push(Math.max(at, clicks[clicks.length - 1] + 0.06)); // two at once: the second a hair later, so both are heard
                } else if (inside.has(ci) && dd > R_OUT) inside.delete(ci);
              });
            }
            clicks.forEach((at) => tl.call(() => wrSfx(ctx, 'click', { gap: 0.03 }), null, at));
            tl.call(() => { if (wrAudio) wrAudio.duck(0.3, GLIDE_DUR + 0.4); }, null, GLIDE);
            tl.call(() => { wrSfx(ctx, 'tada'); if (wrAudio) wrAudio.duck(0.45, 1.1); }, null, LOCK); // found it: a party popper, a crash and a bright fanfare
            tl.to(pp, { u: 1, duration: GLIDE_DUR, ease: 'sine.inOut', onUpdate: () => { const p = along(pp.u); sp.x = p.x; sp.y = p.y; layoutWall(); } }, GLIDE);
            tl.to(magP, { v: 1.2, duration: 0.25, ease: 'power2.out', onUpdate: layoutWall }, LOCK);
            tl.to(wl, { opacity: 0, duration: 0.3 }, LOCK);

            // the chosen poster flies to its place on the movie page; the wall falls away behind it
            const s0 = 1 + (M - 1) * 1.2;
            tl.call(() => { flying = true; }, null, FLY);
            tl.set(fly, { opacity: 1, x: target.cx - pw / 2, y: target.cy - ph / 2, width: pw, height: ph, borderRadius: W * 0.016 * (pw / dest.w), scale: s0, rotation: 0 }, FLY);
            tl.set(imgs[tIdx], { opacity: 0 }, FLY);
            tl.to(fly, { x: dest.x - pw / 2, y: dest.y - ph / 2, scale: dest.w / pw, rotation: tilt, duration: FLY_DUR, ease: 'expo.inOut' }, FLY);
            tl.to(grid, { opacity: 0, scale: 1.25, transformOrigin: `${target.cx}px ${target.cy}px`, duration: 0.7, ease: 'power2.in' }, FLY);
            tl.to([shade, beam], { opacity: 0, duration: 0.5 }, FLY);
            tl.to(wbg, { opacity: 0, duration: 0.6 }, FLY + 0.3);
            tl.set(moviePoster, { opacity: 1 }, FLY + FLY_DUR);
            tl.set(wall, { autoAlpha: 0 }, FLY + FLY_DUR);
          }

          // ---------- slide 9: top 5 overview ----------
          function renderTop(d) {
            const [first, ...rest] = d.top;
            const tierCls = (t) => t.toLowerCase();
            const rows = rest.map((m, k) => `
              <div class="row">
                <div class="rrank">${k + 2}</div>
                <img class="rp" src="${esc(m.poster)}" alt="${esc(m.title)} poster">
                <div class="rt">
                  <div class="rtitle" data-fit="2">${esc(m.title)}</div>
                  <div class="rmeta">${joinDot(m.year, `<b>${m.score}%</b>`, `<span class="tt ${tierCls(m.tier)}">${esc(m.tier)}-Tier</span>`)}</div>
                </div>
              </div>`).join('');
            return `
              <div class="shake">
                <div class="beam"></div>
                <div class="content">
                  <div class="headline"><div>${mask('Your top')} ${mask('5', 'hl')}</div><div>${mask(`of ${d.year}`)}</div></div>
                  <div class="hero">
                    <div class="rays"></div>
                    <div class="hp-wrap"><img class="hp" src="${esc(first.poster)}" alt="${esc(first.title)} poster"></div>
                    <div class="ht">
                      <div class="hrank">#1</div>
                      <div class="htitle" data-fit="3">${esc(first.title)}</div>
                      <div class="hyear">${first.year}</div>
                      <div class="hmeta"><span class="score">0%</span><span class="tier ${tierCls(first.tier)}">${esc(first.tier)}-Tier</span></div>
                    </div>
                  </div>
                  <div class="list">${rows}</div>
                </div>
              </div>
              ${top10Btn()}`;
          }

          function buildTop(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi');
            const beam = q('.beam'), rays = q('.rays');
            const hp = q('.hp'), hrank = q('.hrank'), htitle = q('.htitle'), hyear = q('.hyear');
            const score = q('.score'), tier = q('.hmeta .tier');
            const rows = qa('.row');
            const shakeEl = q('.shake');

            gsap.set(head, { yPercent: 115 });
            gsap.set(rows, { x: W * 0.12, opacity: 0 });
            gsap.set(rows.map((row) => $(row, '.rp')), { rotationY: 75 });
            gsap.set(rows.map((row) => $(row, '.rrank')), { scale: 0.4 });
            gsap.set(hp, { rotationY: -95, scale: 1.15, opacity: 0 });
            gsap.set([hrank, tier, score], { opacity: 0 });
            gsap.set(htitle, { clipPath: 'inset(0% 100% 0% 0%)' });
            gsap.set(hyear, { opacity: 0, y: W * 0.02 });

            tl.to(beam, { opacity: 0.55, duration: 1.4, ease: 'power2.out' }, 0);
            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);

            // a recap: the rows cascade in quickly, #1 still gets the spotlight
            const L = 0.9, STEP = 0.38;
            for (let j = 0; j < rows.length; j++) {
              const row = rows[rows.length - 1 - j], t = L + j * STEP;
              tl.to(row, { x: 0, opacity: 1, duration: 0.85, ease: 'expo.out' }, t);
              tl.to($(row, '.rp'), { rotationY: 0, duration: 1, ease: 'back.out(1.4)' }, t);
              tl.to($(row, '.rrank'), { scale: 1, duration: 0.6, ease: 'back.out(2.4)' }, t + 0.1);
            }

            const H = L + rows.length * STEP + 0.35;
            tl.to(beam, { opacity: 1, duration: 0.8, ease: 'power2.out' }, H - 0.3);
            tl.fromTo(rays, { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1, duration: 1.3, ease: 'expo.out', immediateRender: false }, H);
            tl.to(hp, { rotationY: 0, scale: 1, opacity: 1, duration: 1.2, ease: 'back.out(1.3)' }, H);
            tl.fromTo(hrank, { scale: 2.4, rotation: -12 }, { scale: 1, rotation: 0, opacity: 1, duration: 0.65, ease: 'back.out(2.4)', immediateRender: false }, H + 0.45);
            tl.add(shake(shakeEl, 0.8, 0.3), H + 0.6);
            if (!REDUCE) tl.fromTo(flash, { opacity: 0.16 }, { opacity: 0, duration: 0.45, immediateRender: false }, H + 0.6);
            tl.to(htitle, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1, ease: 'expo.out' }, H + 0.9);
            tl.to(hyear, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out' }, H + 1.1);
            tl.set(score, { opacity: 1 }, H + 1.1);
            tl.add(countTo(score, DATA.top[0].score, 1.2, '%'), H + 1.1);
            tl.fromTo(tier, { scale: 2, rotation: -14 }, { scale: 1, rotation: -3, opacity: 1, duration: 0.55, ease: 'back.out(2.4)', immediateRender: false }, H + 2.2);
            showTop10Button(ctx, H + 2.8, { title: 'Your top 10 movies', kind: 'movies', rows: [...DATA.top, ...TOP10_REST] });

            tl.call(() => {
              ctx.loops.push(
                gsap.to(rays, { rotation: '+=360', duration: 60, repeat: -1, ease: 'none' }),
                gsap.fromTo(beam, { rotation: -4 }, { rotation: 4, duration: 4.5, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
                gsap.to(hp, { y: -W * 0.01, duration: 2, yoyo: true, repeat: -1, ease: 'sine.inOut' }),
              );
            }, null, H + 3);
          }

          // ================= new pages (wrapped task: least favorites, people, awards, words, themes, 2027, finale) =================

          // ---------- themes: the TMDB keywords that came up most, on label-maker tape ----------
          function renderThemes(d) {
            const [first, ...rest] = d.themes;
            const TAPES = [['var(--hot)', 'var(--paper)'], ['var(--pop)', 'var(--ink)'], ['var(--paper)', 'var(--ink)'], ['var(--deep)', 'var(--paper)']];
            return `
              <div class="shake">
                <div class="content">
                  ${twoLineHead('Your movies', 'were about…')}
                  <div class="th-name">${esc(first[0])}</div>
                  <div class="th-n">in <b>${first[1]} of your ${d.movies}</b> movies</div>
                  <div class="tapes">${rest.map(([t, n], k) => `<span class="tape" style="--tb:${TAPES[k % TAPES.length][0]};--tf:${TAPES[k % TAPES.length][1]}"><span class="tp-t" data-fit="1" data-fit-wrap="2">${esc(t)}</span><small>${n} ${noun(n, 'movie')}</small></span>`).join('')}</div>
                  ${d.themeFav ? `<p class="tfoot">${mask('Your favorite, though?')} ${mask(`<b>${esc(d.themeFav[0])}</b> movies averaged <b>${d.themeFav[1].toFixed(1)}</b>.`)}</p>` : ''}
                </div>
              </div>`;
          }

          function buildThemes(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), foot = qa('.tfoot .mi'), name = q('.th-name'), sub = q('.th-n'), tapes = qa('.tape');
            const shakeEl = q('.shake');
            fitText(name, name.textContent.toUpperCase(), DISPLAY, W * 0.17, q('.content').clientWidth);
            gsap.set([...head, ...foot], { yPercent: 115 });
            gsap.set([name, sub], { opacity: 0 });
            gsap.set(tapes, { x: -W, rotation: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            tl.fromTo(name, { opacity: 0, scale: 1.6, rotation: -5 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(2.2)', immediateRender: false }, 1.2);
            tl.add(shake(shakeEl, 0.7, 0.3), 1.35);
            tl.to(sub, { opacity: 1, duration: 0.5 }, 1.7);
            // each theme is printed out on a strip of label tape and slapped on
            tapes.forEach((t, k) => tl.to(t, { x: 0, rotation: k % 2 ? 1.6 : -1.6, duration: 0.7, ease: 'back.out(1.4)' }, 2.4 + k * 0.4));
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.15 }, 2.4 + tapes.length * 0.4 + 0.6);
          }

          // ---------- least favorites: the bottom five, stamped PASS ----------
          function renderLeast(d) {
            const [w, ...rest] = d.least;
            const tc = (t) => t.toLowerCase();
            return `
              <div class="shake">
                <div class="content">
                  ${twoLineHead('The ones', 'that missed')}
                  <div class="lhero">
                    <div class="lh-poster"><img src="${esc(w.poster)}" alt="${esc(w.title)} poster"><span class="lstamp">Pass</span></div>
                    <div class="lht"><div class="lh-label">Your least favorite</div><div class="lh-title" data-fit="3">${esc(w.title)}</div><div class="lh-year">${w.year}</div><div class="lh-meta"><span class="lh-score">0%</span><span class="tier ${tc(w.tier)}">${esc(w.tier)}-Tier</span></div></div>
                  </div>
                  <div class="llist">${rest.map((m, k) => `<div class="lrow"><div class="l-rank">${k + 2}</div><img class="l-img" src="${esc(m.poster)}" alt="${esc(m.title)} poster"><div class="l-t"><div class="l-title" data-fit="2">${esc(m.title)}</div><div class="l-meta">${joinDot(m.year, `<b>${m.score}%</b>`, `<span class="tt ${tc(m.tier)}">${esc(m.tier)}-Tier</span>`)}</div></div></div>`).join('')}</div>
                  <p class="lfoot">${mask(`That's <b>${Math.round(d.avgOverall - w.score)} ${noun(Math.round(d.avgOverall - w.score), 'point')}</b> below`)} ${mask('your average movie. Ouch.')}</p>
                </div>
              </div>`;
          }

          function buildLeast(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth, H = stage.clientHeight;
            const head = qa('.headline .mi'), foot = qa('.lfoot .mi');
            const poster = q('.lh-poster img'), stamp = q('.lstamp'), info = qa('.lht > *'), score = q('.lh-score'), tier = q('.lh-meta .tier');
            const rows = qa('.lrow'), shakeEl = q('.shake');
            gsap.set([...head, ...foot], { yPercent: 115 });
            gsap.set(rows, { y: W * 0.06, opacity: 0 });
            gsap.set(poster, { y: -H * 0.4, rotation: -8, opacity: 0 });
            gsap.set(stamp, { opacity: 0, scale: 2.6 });
            gsap.set([...info, tier], { opacity: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            // #5 up to #2 first, then the worst one drops in and gets stamped
            for (let j = 0; j < rows.length; j++) tl.to(rows[rows.length - 1 - j], { y: 0, opacity: 1, duration: 0.7, ease: 'power3.out' }, 0.9 + j * 0.3);
            const P = 0.9 + rows.length * 0.3 + 0.4;
            tl.to(poster, { y: 0, rotation: 3, opacity: 1, duration: 0.9, ease: 'bounce.out' }, P);
            tl.to(info.filter((n) => !n.classList.contains('lh-meta')), { opacity: 1, duration: 0.5, stagger: 0.15 }, P + 0.6);
            tl.to(q('.lh-meta'), { opacity: 1, duration: 0.3 }, P + 1.0);
            tl.add(countTo(score, DATA.least[0].score, 0.9, '%'), P + 1.0);
            tl.fromTo(tier, { scale: 2, rotation: -14 }, { scale: 1, rotation: -3, opacity: 1, duration: 0.5, ease: 'back.out(2.4)', immediateRender: false }, P + 1.9);
            tl.to(stamp, { opacity: 1, scale: 1, duration: 0.35, ease: 'power4.in' }, P + 2.2);
            tl.add(shake(shakeEl, 0.9, 0.3), P + 2.55);
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.2 }, P + 3.0);
          }

          // ---------- your own awards show: the best movie in each rating ----------
          const AWARD_CATS = ['Acting', 'Plot', 'Cinematography', 'Sound', 'Dialogue', 'Pacing'];
          const TROPHY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v3a5 5 0 0 1-10 0Zm-3 1h3v2a3 3 0 0 1-3-2Zm16 0h-3v2a3 3 0 0 0 3-2ZM11 12.5h2V17h3v3H8v-3h3Z"/></svg>';
          function awardWinners() {
            const pool = [...DATA.top, ...TOP10_REST];
            return AWARD_CATS.map((c) => {
              const m = pool.reduce((a, b) => (b.subs[c] > a.subs[c] ? b : a));
              return { c, m, v: m.subs[c] };
            });
          }

          function renderAwards(d) {
            const wins = awardWinners();
            const distinct = new Set(wins.map((x) => x.m.title)).size;
            const tally = {};
            wins.forEach((x) => { tally[x.m.title] = (tally[x.m.title] || 0) + 1; });
            const [bigT, bigN] = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
            const foot = distinct === wins.length
              ? `${mask('Six categories.')} ${mask('<b>Six different winners.</b>')}`
              : `${mask(`<b>${esc(bigT)}</b> took home`)} ${mask(`<b>${bigN} awards.</b>`)}`;
            return `
              <div class="shake">
                <div class="content">
                  ${twoLineHead('And the', 'award goes to…')}
                  <div class="agrid">${wins.map((x) => `
                    <div class="aw">
                      <div class="aw-cat">${TROPHY}<span><small>Best</small><b data-fit="1" data-fit-group="aw">${esc(x.c)}</b></span></div>
                      <div class="aw-body"><img src="${esc(x.m.poster)}" alt="${esc(x.m.title)} poster"><div class="aw-t"><div class="aw-title" data-fit="3">${esc(x.m.title)}</div><div class="aw-score" data-n="${x.v}">0%</div></div></div>
                    </div>`).join('')}</div>
                  <p class="afoot">${foot}</p>
                </div>
              </div>`;
          }

          function buildAwards(ctx) {
            const { el, tl } = ctx;
            const qa = (s) => $$(el, s);
            const head = qa('.headline .mi'), foot = qa('.afoot .mi'), tiles = qa('.aw'), scores = qa('.aw-score');
            gsap.set([...head, ...foot], { yPercent: 115 });
            gsap.set(tiles, { rotationY: -90, opacity: 0 });
            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            // envelope after envelope: each tile flips open to show its winner
            tiles.forEach((t, k) => {
              const at = 1.1 + k * 0.55;
              tl.to(t, { rotationY: 0, opacity: 1, duration: 0.7, ease: 'back.out(1.4)' }, at);
              tl.add(countTo(scores[k], +scores[k].dataset.n, 0.7, '%'), at + 0.3);
            });
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.15 }, 1.1 + tiles.length * 0.55 + 0.6);
          }

          // ---------- people: most-watched + highest-rated directors and actors, with their real photos ----------
          // Photos are the same TMDB headshots the Data Dash shows (swift-api `person` → profile_path), bundled as files.
          const face = (p, cls = '') => `<img class="face ${cls}" src="${esc(p.photo)}" alt="${esc(p.name)}">`;
          const dirRanked = (d) => d.directors.filter((p) => p.n >= 2).slice().sort((a, b) => b.avg - a.avg);
          const actRanked = (d) => d.actors.filter((p) => p.n >= 2).slice().sort((a, b) => b.acting - a.acting);

          // most-watched directors: #1 on a director's slate, #2-5 below
          function renderDirectors(d) {
            const [first, ...rest] = d.directors.slice(0, 5);
            return `
              <div class="shake">
                <div class="content">
                  ${twoLineHead('Most-watched', 'directors')}
                  <div class="slate">
                    <div class="sl-top"></div>
                    <div class="sl-body">
                      ${face(first)}
                      <div class="sl-f">
                        <div class="sl-row"><small>Director</small><b data-fit="1">${esc(first.name)}</b></div>
                        <div class="sl-nums">
                          <div class="sl-row"><small>Movies</small><b class="big">${first.n}</b></div>
                          <div class="sl-row"><small>Hours</small><b class="big">${first.hours}</b></div>
                          <div class="sl-row"><small>Avg score</small><b class="big">${first.avg.toFixed(1)}</b></div>
                        </div>
                        <div class="sl-row"><small>Your favorite of theirs</small><b data-fit="1" data-fit-wrap="2">${esc(first.best.title)} · ${first.best.score}%</b></div>
                      </div>
                    </div>
                  </div>
                  <div class="plist">${rest.map((p, k) => `<div class="prow"><div class="p-rank">${k + 2}</div>${face(p, 'round')}<div class="p-t"><div class="p-name" data-fit="1">${esc(p.name)}</div><div class="p-meta"><b>${p.n}</b> ${noun(p.n, 'movie')} · <b>${p.hours}</b> hrs · <b>${p.avg.toFixed(1)}</b> avg</div></div></div>`).join('')}</div>
                </div>
              </div>
              ${top10Btn()}`;
          }

          function buildDirectors(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), slate = q('.slate'), stick = q('.sl-top'), photo = q('.sl-body .face'), fields = qa('.sl-f > *'), rows = qa('.prow'), shakeEl = q('.shake');
            gsap.set(head, { yPercent: 115 });
            gsap.set(slate, { y: W * 0.6, opacity: 0, rotation: -3 });
            gsap.set(stick, { rotation: -14 });
            gsap.set(photo, { opacity: 0, scale: 1.12 });
            gsap.set(fields, { opacity: 0, x: W * 0.03 });
            gsap.set(rows, { x: W * 0.12, opacity: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            tl.to(slate, { y: 0, opacity: 1, rotation: -1, duration: 0.8, ease: 'back.out(1.3)' }, 0.9);
            // the clapper snaps shut, then the slate fills in
            tl.to(stick, { rotation: 0, duration: 0.14, ease: 'power4.in' }, 1.75);
            tl.add(shake(shakeEl, 0.7, 0.3), 1.89);
            tl.to(photo, { opacity: 1, scale: 1, duration: 0.7, ease: 'power3.out' }, 1.95);
            tl.to(fields, { opacity: 1, x: 0, duration: 0.5, ease: 'power3.out', stagger: 0.2 }, 2.15);
            rows.forEach((row, k) => tl.to(row, { x: 0, opacity: 1, duration: 0.7, ease: 'expo.out' }, 3.1 + k * 0.22));
            showTop10Button(ctx, 4.5, { title: 'Your most-watched directors', kind: 'people', value: 'n', rows: DATA.directors.slice(0, 10) });
          }

          // highest-rated directors: your average score for their movies (2 or more)
          function renderDirScores(d) {
            const rows = dirRanked(d).slice(0, 5);
            const x = (v) => Math.max(4, (v - 50) / 50 * 100); // bars run from 50 to 100
            return `
              <div class="shake">
                <div class="content">
                  ${twoLineHead('Highest-rated', 'directors')}
                  <p class="plead">${mask('Your average score for their movies')} ${mask('(2 or more)')}</p>
                  <div class="hrows">${rows.map((p, i) => `<div class="hrow${i === 0 ? ' top' : ''}">${face(p, 'round')}<div class="h-t"><div class="h-head"><span class="h-name" data-fit="1">${esc(p.name)}</span><b class="h-val" data-v="${p.avg}">0.0</b></div><div class="h-bar"><i style="width:${x(p.avg).toFixed(1)}%"></i></div><div class="h-sub">${p.n} ${noun(p.n, 'movie')}</div></div></div>`).join('')}</div>
                </div>
              </div>
              ${top10Btn()}`;
          }

          function buildDirScores(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), lead = qa('.plead .mi'), rows = qa('.hrow'), faces = qa('.hrow .face'), bars = qa('.h-bar i'), vals = qa('.h-val');
            gsap.set([...head, ...lead], { yPercent: 115 });
            gsap.set(rows, { opacity: 0, x: W * 0.08 });
            gsap.set(faces, { scale: 0 });
            gsap.set(bars, { scaleX: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            tl.to(lead, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.12 }, 0.9);
            // #5 up to #1, so the top spot lands last
            for (let j = 0; j < rows.length; j++) {
              const k = rows.length - 1 - j, t = 1.5 + j * 0.38;
              tl.to(rows[k], { opacity: 1, x: 0, duration: 0.6, ease: 'power3.out' }, t);
              tl.to(faces[k], { scale: 1, duration: 0.5, ease: 'back.out(2.2)' }, t);
              tl.to(bars[k], { scaleX: 1, duration: 0.9, ease: 'expo.out' }, t + 0.2);
              tl.add(countDec(vals[k], +vals[k].dataset.v, 0.9), t + 0.2);
            }
            const T = 1.5 + rows.length * 0.38;
            tl.fromTo(faces[0], { scale: 1 }, { scale: 1.12, duration: 0.18, yoyo: true, repeat: 1, ease: 'power2.out', immediateRender: false }, T);
            showTop10Button(ctx, T + 0.8, { title: 'Your highest-rated directors', kind: 'people', value: 'avg', rows: dirRanked(DATA).slice(0, 10) });
          }

          // most-watched actors: a polaroid for #1 with what you watched together, four smaller ones below
          function renderActors(d) {
            const [first, ...rest] = d.actors.slice(0, 5);
            return `
              <div class="shake">
                <div class="content">
                  ${twoLineHead('Most-watched', 'actors')}
                  <div class="phero">
                    <div class="pol">${face(first)}<div class="pcap" data-fit="2">${esc(first.name)}</div></div>
                    <div class="pstats">
                      <div class="ps"><b>${first.n}</b><small>${noun(first.n, 'movie')} together</small></div>
                      <div class="ps"><b>${first.hours}</b><small>${noun(first.hours, 'hour')} on your screen</small></div>
                      <div class="ps"><b>${first.avg.toFixed(1)}</b><small>your average score</small></div>
                      <div class="ps best"><small>Your favorite</small><b data-fit="2">${esc(first.best.title)} · ${first.best.score}%</b></div>
                    </div>
                  </div>
                  <div class="prow4">${rest.map((p) => `<div class="pol">${face(p)}<div class="pcap" data-fit="2">${esc(p.name)}</div><div class="pn">${p.n} ${noun(p.n, 'movie')}</div></div>`).join('')}</div>
                </div>
              </div>
              ${top10Btn()}`;
          }

          function buildActors(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth, H = stage.clientHeight;
            const head = qa('.headline .mi'), big = q('.phero .pol'), stats = qa('.ps'), small = qa('.prow4 .pol'), photos = qa('.pol .face'), shakeEl = q('.shake');
            gsap.set(head, { yPercent: 115 });
            gsap.set(big, { y: -H * 0.5, rotation: -18, opacity: 0 });
            gsap.set(stats, { opacity: 0, x: W * 0.04 });
            gsap.set(small, { y: W * 0.5, rotation: () => r(-14, 14), opacity: 0 });
            // each photo starts washed out and develops, like a real polaroid
            if (!REDUCE) gsap.set(photos, { filter: 'brightness(2.3) saturate(0)' });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            tl.to(big, { y: 0, rotation: -3, opacity: 1, duration: 0.9, ease: 'back.out(1.3)' }, 0.9);
            tl.add(shake(shakeEl, 0.6, 0.3), 1.6);
            if (!REDUCE) tl.to(photos[0], { filter: 'brightness(1) saturate(1)', duration: 1.6, ease: 'power1.out' }, 1.2);
            tl.to(stats, { opacity: 1, x: 0, duration: 0.5, ease: 'power3.out', stagger: 0.25 }, 2.0);
            small.forEach((p, k) => {
              const t = 3.0 + k * 0.22;
              tl.to(p, { y: 0, rotation: k % 2 ? 3 : -3, opacity: 1, duration: 0.7, ease: 'back.out(1.4)' }, t);
              if (!REDUCE) tl.to(photos[k + 1], { filter: 'brightness(1) saturate(1)', duration: 1.2, ease: 'power1.out' }, t + 0.2);
            });
            showTop10Button(ctx, 4.6, { title: 'Your most-watched actors', kind: 'people', value: 'n', rows: DATA.actors.slice(0, 10) });
          }

          // best performances: actors ranked by the Acting score you gave their movies (2 or more), on a podium
          function renderPerformances(d) {
            const rows = actRanked(d).slice(0, 5);
            const pods = [[rows[1], 'p2', 2], [rows[0], 'p1', 1], [rows[2], 'p3', 3]];
            return `
              <div class="shake">
                <div class="content">
                  ${twoLineHead('Your best', 'performances')}
                  <p class="plead">${mask('Ranked by the Acting score you gave')} ${mask('their movies (2 or more)')}</p>
                  <div class="podium">${pods.map(([p, cls, rank]) => `<div class="pod ${cls}">${face(p, 'round')}<div class="pod-name" data-fit="2">${esc(p.name)}</div><div class="pod-val"><b data-v="${p.acting}">0.0</b><small>Acting · ${p.n} ${noun(p.n, 'movie')}</small></div><div class="block">${rank}</div></div>`).join('')}</div>
                  <div class="plist">${rows.slice(3).map((p, k) => `<div class="prow"><div class="p-rank">${k + 4}</div>${face(p, 'round')}<div class="p-t"><div class="p-name" data-fit="1">${esc(p.name)}</div><div class="p-meta"><b>${p.acting.toFixed(1)}</b> Acting · <b>${p.n}</b> ${noun(p.n, 'movie')}</div></div></div>`).join('')}</div>
                </div>
              </div>
              ${top10Btn()}`;
          }

          function buildPerformances(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), lead = qa('.plead .mi'), pods = qa('.pod'), rows = qa('.prow'), shakeEl = q('.shake');
            gsap.set([...head, ...lead], { yPercent: 115 });
            pods.forEach((p) => {
              gsap.set($(p, '.block'), { scaleY: 0 });
              gsap.set($(p, '.face'), { scale: 0 });
              gsap.set([$(p, '.pod-name'), $(p, '.pod-val')], { opacity: 0 });
            });
            gsap.set(rows, { x: W * 0.12, opacity: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            tl.to(lead, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.12 }, 0.9);
            // the podium builds 3rd, then 2nd, then 1st
            [2, 0, 1].forEach((k, j) => {
              const p = pods[k], t = 1.5 + j * 0.7, val = $(p, '.pod-val b');
              tl.to($(p, '.block'), { scaleY: 1, duration: 0.6, ease: 'back.out(1.6)' }, t);
              tl.to($(p, '.face'), { scale: 1, duration: 0.55, ease: 'back.out(2.2)' }, t + 0.3);
              tl.to([$(p, '.pod-name'), $(p, '.pod-val')], { opacity: 1, duration: 0.4 }, t + 0.45);
              tl.add(countDec(val, +val.dataset.v, 0.8), t + 0.45);
            });
            tl.add(shake(shakeEl, 0.8, 0.3), 3.2);
            if (!REDUCE) tl.fromTo(flash, { opacity: 0.16 }, { opacity: 0, duration: 0.4, immediateRender: false }, 3.2);
            rows.forEach((row, k) => tl.to(row, { x: 0, opacity: 1, duration: 0.7, ease: 'expo.out' }, 3.9 + k * 0.25));
            showTop10Button(ctx, 4.8, { title: 'Your best performances', kind: 'people', value: 'acting', rows: actRanked(DATA).slice(0, 10) });
          }

          // ---------- most-used review words: the filler filter ----------
          // A word counts once per review ("in 12 of your reviews"), so one rant repeating a word can't win.
          // Thrown out before counting:
          //   1. everyday English filler (the, and, but, was, just, really…)
          //   2. words every movie review uses (movie, film, watch, scene, plot, acting…), which would win for everyone
          //   3. vague verdict words (good, great, bad, liked, loved…), which say nothing about YOUR taste
          //   4. any word from the title of the movie being reviewed ("Avengers" in an Avengers review)
          //   5. numbers, and anything shorter than 3 letters
          // Plurals fold into the singular when both appear ("characters" counts as "character").
          const FILLER = new Set(`
            a about above after again against all almost alone along already also although always am among an and another any anyone anything are
            around as at away back be became because become been before being below best better between both but by came can cannot could did do does
            doing done down during each either else enough especially even ever every everyone everything few find first for from front full gave get
            gets getting give given go goes going gone got had has have having he her here hers herself him himself his how however i if in into is it its
            itself just keep kept last least less let lets made make makes making many may me might mine more most mostly much must my myself near
            need never new next no none nor not nothing now of off often oh on once one only onto or other others our ours ourselves out over own part
            per perhaps put quite rather rest said same saw say says second see seem seemed seems seen several shall she should show showed shows since
            so some somehow someone something sometimes still such take taken than that the their theirs them themselves then there these they thing
            things think this those though through thus till to together too took toward towards try two under until up upon us use used very via
            want was way ways we well went were what whatever when where whether which while who whole whom whose why will with within without would
            yes yet you your yours yourself yourselves im ive id ill youre youve theyre thats theres whats isnt wasnt dont doesnt didnt cant couldnt
            wont wouldnt shouldnt arent werent havent hasnt hadnt lot lots bit little kind sort really pretty actually honestly definitely probably
            maybe literally basically overall totally truly absolutely simply certainly completely entirely highly super extremely incredibly
            movie movies film films watch watched watching rewatch rewatched rewatching scene scenes story stories plot plots acting actor actors
            actress actresses character characters cast director directed directing script screenplay cinematography sound pacing dialogue
            ending endings start beginning middle time times minute minutes hour hours year years part parts sequel sequels franchise rating
            rate rated review reviews theater theaters cinema
            good great bad okay ok fine nice decent solid amazing awesome cool fun like liked likes love loved loves enjoy enjoyed enjoyable
            dislike disliked hate hated feel felt feels feeling think thought thinking really worth fan
          `.split(/\s+/).filter(Boolean));

          function topReviewWords(reviews, n = 7) {
            const counts = new Map();
            let total = 0;
            reviews.forEach(({ title, text }) => {
              const tokens = String(text || '').toLowerCase().replace(/\bhttps?:\/\/\S+|\bwww\.\S+|\S+@\S+\.\S+/g, ' ').replace(/[’`]/g, "'").match(/[a-z0-9][a-z0-9']*/g) || [];
              total += tokens.length;
              const titleWords = new Set((String(title || '').toLowerCase().match(/[a-z0-9]+/g) || []));
              const seen = new Set();
              tokens.forEach((raw) => {
                const w = raw.replace(/'s$/, '').replace(/'/g, '');
                if (w.length < 3 || w.length > 20 || /\d/.test(w) || FILLER.has(w) || titleWords.has(w) || seen.has(w)) return;
                seen.add(w);
                counts.set(w, (counts.get(w) || 0) + 1);
              });
            });
            [...counts.keys()].forEach((w) => {
              const one = w.endsWith('s') ? w.slice(0, -1) : null;
              if (one && counts.has(one)) { counts.set(one, counts.get(one) + counts.get(w)); counts.delete(w); }
            });
            return { words: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n), total };
          }

          // ---------- most-used review words, typed out ----------
          function renderWords(d) {
            const [[w0, n0], ...rest] = topReviewWords(d.reviews, 7).words;
            return `
              <div class="shake">
                <div class="content">
                  ${twoLineHead('Your most-used', 'review words')}
                  <div class="sheet">
                    <div class="w-lab">Word of the year</div>
                    <div class="w-big">“${esc(w0)}”</div>
                    <div class="w-n">in <b>${n0} of your reviews</b></div>
                    <div class="wlist">${rest.slice(0, 6).map(([w, n]) => `<div class="wrow"><span>${esc(w)}</span><i></i><span>${n}</span></div>`).join('')}</div>
                  </div>
                  <p class="wfoot">${mask(`You wrote <b>${d.wordsTotal.toLocaleString('en-US')} ${noun(d.wordsTotal, 'word')}</b>`)} ${mask('of reviews this year.')}</p>
                </div>
              </div>`;
          }

          function buildWords(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const head = qa('.headline .mi'), foot = qa('.wfoot .mi'), sheet = q('.sheet'), big = q('.w-big');
            fitText(big, big.textContent, TYPEFACE, W * 0.11, sheet.clientWidth - W * 0.1);
            const chars = splitChars(big), lab = q('.w-lab'), wn = q('.w-n'), rows = qa('.wrow');
            gsap.set([...head, ...foot], { yPercent: 115 });
            gsap.set(sheet, { y: W * 0.5, opacity: 0, rotation: -2 });
            gsap.set([lab, wn, ...rows], { opacity: 0 });

            tl.to(head, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.14 }, 0.3);
            tl.to(sheet, { y: 0, opacity: 1, rotation: 1, duration: 0.8, ease: 'back.out(1.3)' }, 0.9);
            tl.to(lab, { opacity: 1, duration: 0.3 }, 1.6);
            // the word of the year gets typed out one key at a time
            tl.to(chars, { opacity: 1, duration: 0.01, stagger: 0.09 }, 1.9);
            const T = 1.9 + chars.length * 0.09 + 0.2;
            tl.fromTo(sheet, { x: 0 }, { x: W * 0.004, duration: 0.04, repeat: 3, yoyo: true, immediateRender: false }, T);
            tl.to(wn, { opacity: 1, duration: 0.4 }, T + 0.2);
            tl.to(rows, { opacity: 1, duration: 0.25, stagger: 0.28 }, T + 0.7);
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.15 }, T + 0.7 + rows.length * 0.28 + 0.4);
          }

          // ---------- your watchlist for next year: your Bucket List + picks from the recommendation algorithm ----------
          // Two clearly labelled sources. The button adds the picks to the Bucket List (in the real app: addMovieToList
          // for each pick, the same as a right swipe on Discover). Picks come from the same taste-scored, unseen,
          // already-released deck as the Home "You Might Like" strip, minus anything already on the Bucket List.
          const WL_ICONS = {
            bucket: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Z"/></svg>',
            spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4Z"/></svg>',
            plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z"/></svg>',
            check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 16.2 5.3 12l-1.4 1.4 5.6 5.6L20.1 8.4 18.7 7z"/></svg>',
          };

          function renderBucket(d) {
            const b = d.bucket, shown = b.movies.slice(0, 3), more = b.count - shown.length;
            return `
              <div class="shake">
                <div class="content">
                  <div class="marq"><small>Your watchlist for</small><b>${d.year + 1}</b></div>
                  <div class="wl">
                    <div class="wl-head"><span class="wl-tag bl">${WL_ICONS.bucket}On your Bucket List</span><span class="wl-n"><b class="bk-count" data-n="${b.count}">${b.count}</b> ${noun(b.count, 'movie')}</span></div>
                    <div class="wl-row">${shown.map((m) => `<img class="wl-post" src="${esc(m.poster)}" alt="${esc(m.title)} (${m.year}) poster">`).join('')}${more > 0 ? `<div class="wl-more">+${more}<small>more</small></div>` : ''}</div>
                  </div>
                  ${b.picks.length ? `<div class="wl picks">
                    <div class="wl-head"><span class="wl-tag pk">${WL_ICONS.spark}Picked for you</span><span class="wl-n">based on your taste</span></div>
                    <div class="wl-row">${b.picks.map((m) => `<div class="wl-pick"><img class="wl-post" src="${esc(m.poster)}" alt="${esc(m.title)} (${m.year}) poster">${m.match != null ? `<span class="wl-match">${m.match}% match</span>` : ''}<i class="wl-done">${WL_ICONS.check}</i></div>`).join('')}</div>
                    <button type="button" class="ui wl-add">${WL_ICONS.plus}<span>Add ${b.picks.length === 1 ? 'it' : `these ${b.picks.length}`} to your Bucket List</span></button>
                  </div>` : ''}
                  ${b.longest && b.longest.added ? `<p class="bfoot">${b.count > 1 ? `${mask(`<b>${esc(b.longest.title)}</b> has waited the longest:`)} ${mask(`it's been on your list since ${fmtDate(b.longest.added)}.`)}` : `${mask(`<b>${esc(b.longest.title)}</b> has been on your list`)} ${mask(`since ${fmtDate(b.longest.added)}.`)}`}</p>` : ''}
                </div>
              </div>`;
          }

          function buildBucket(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const marq = q('.marq'), heads = qa('.wl-head'), bposts = qa('.wl:not(.picks) .wl-row > *'), picks = qa('.wl-pick');
            const matches = qa('.wl-match'), dones = qa('.wl-done'), btn = q('.wl-add'), count = q('.bk-count'), foot = qa('.bfoot .mi');
            gsap.set(marq, { y: -W * 0.6, opacity: 0 });
            gsap.set(heads, { opacity: 0, x: -W * 0.04 });
            gsap.set([...bposts, ...picks], { y: W * 0.3, opacity: 0, rotation: () => r(-8, 8) });
            gsap.set([...matches, ...dones], { scale: 0 });
            if (btn) gsap.set(btn, { opacity: 0, y: W * 0.03, pointerEvents: 'none' });
            gsap.set(foot, { yPercent: 115 });

            tl.to(marq, { y: 0, opacity: 1, duration: 1, ease: 'bounce.out' }, 0.3);
            // what's already on your list…
            tl.to(heads[0], { opacity: 1, x: 0, duration: 0.5, ease: 'power3.out' }, 1.3);
            tl.to(bposts, { y: 0, opacity: 1, rotation: 0, duration: 0.7, ease: 'back.out(1.3)', stagger: 0.15 }, 1.5);
            // …and what the algorithm thinks you'll like, each with its match score
            if (heads[1]) tl.to(heads[1], { opacity: 1, x: 0, duration: 0.5, ease: 'power3.out' }, 2.6);
            picks.forEach((p, k) => tl.to(p, { y: 0, opacity: 1, rotation: k % 2 ? 2 : -2, duration: 0.7, ease: 'back.out(1.3)' }, 2.8 + k * 0.2));
            tl.to(matches, { scale: 1, duration: 0.4, ease: 'back.out(2.4)', stagger: 0.15 }, 3.5);
            if (btn) {
              tl.to(btn, { opacity: 1, y: 0, duration: 0.5, ease: 'back.out(2)' }, 4.1);
              tl.set(btn, { pointerEvents: 'auto' }, 4.1);
            }
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.15 }, 4.6);

            if (btn) btn.addEventListener('click', () => {
              if (btn.classList.contains('done')) return;
              btn.classList.add('done');
              hooks.addPicks(DATA.bucket.picks); // the real add (each pick → the Bucket List)
              btn.innerHTML = `${WL_ICONS.check}<span>Added to your Bucket List</span>`;
              picks.forEach((p, k) => gsap.fromTo(p, { y: 0 }, { y: -W * 0.04, duration: 0.18, yoyo: true, repeat: 1, delay: k * 0.12, ease: 'power2.out' }));
              gsap.to(dones, { scale: 1, duration: 0.45, ease: 'back.out(2.6)', stagger: 0.12, delay: 0.15 });
              const from = +count.dataset.n;
              ctx.loops.push(countTo(count, from + picks.length, 0.8, '', from));
            });
          }

          // ---------- finale: that's a wrap ----------
          function renderFinale(d) {
            const top = d.top[0];
            const stats = [
              ['Movies', d.movies.toLocaleString('en-US'), true], ['Hours in the dark', d.hours >= 1 ? d.hours.toLocaleString('en-US') : '', true],
              ['Top genre', (d.genres[0] || [''])[0]], ['Go-to director', (d.directors[0] || { name: '' }).name], ['Most-watched actor', (d.actors[0] || { name: '' }).name], ['Your personality', personaPick(d).name],
            ].filter(([, v]) => v !== '' && v != null);
            return `
              <div class="shake">
                <div class="content">
                  <div class="wrapt">${mask("That's")}<br>${mask('a wrap')}</div>
                  <div class="fcard">
                    <div class="fpost"><img src="${esc(top.poster)}" alt="${esc(top.title)} poster"><small>#1 of ${d.year}</small></div>
                    <div class="fstats">${stats.map(([l, v, big]) => `<div class="fstat"><small>${esc(l)}</small><b class="${big ? 'big' : ''}" data-fit="2">${esc(v)}</b></div>`).join('')}</div>
                  </div>
                  <p class="ffoot">${mask(`See you in ${d.year + 1}`)}</p>
                </div>
                ${bitsHtml(16)}
              </div>`;
          }

          function buildFinale(ctx) {
            const { el, tl } = ctx;
            const q = (s) => $(el, s), qa = (s) => $$(el, s);
            const W = stage.clientWidth;
            const title = qa('.wrapt .mi'), card = q('.fcard'), post = q('.fpost'), stats = qa('.fstat'), foot = qa('.ffoot .mi'), bits = qa('.bit'), shakeEl = q('.shake');
            gsap.set([...title, ...foot], { yPercent: 115 });
            gsap.set(card, { y: W * 0.7, opacity: 0, rotation: 3 });
            gsap.set(post, { rotationY: 90 });
            gsap.set(stats, { opacity: 0, x: W * 0.04 });

            tl.to(title, { yPercent: 0, duration: 0.7, ease: 'back.out(1.6)', stagger: 0.18 }, 0.3);
            tl.add(shake(shakeEl, 1, 0.35), 0.75);
            tl.call(() => wrSfx(ctx, 'applause', { dur: 4 }), null, 0.75);
            if (!REDUCE) tl.fromTo(flash, { opacity: 0.25 }, { opacity: 0, duration: 0.4, immediateRender: false }, 0.75);
            burstBits(tl, bits, 0.75);
            tl.to(card, { y: 0, opacity: 1, rotation: -1, duration: 0.9, ease: 'back.out(1.3)' }, 1.4);
            tl.to(post, { rotationY: 0, duration: 0.8, ease: 'back.out(1.5)' }, 2.0);
            tl.to(stats, { opacity: 1, x: 0, duration: 0.5, ease: 'power3.out', stagger: 0.22 }, 2.2);
            tl.to(foot, { yPercent: 0, duration: 0.8, ease: 'expo.out' }, 2.2 + stats.length * 0.22 + 0.5);
          }

          // ---------- story player ----------
          // Nothing moves on its own: every page stays up until you tap (right = next, left = back). The top bar for the
          // current page fills while its animation plays, and after 15 s without a tap a little hand reminds you to tap.
          // The story is told in sections, each opened by a short prep text page.
          const textSlide = (cfg) => ({ cls: 'st t-' + cfg.motif, render: () => renderText(cfg), build: (ctx) => buildText(ctx, cfg) });
          const dataSlide = (cls, render, build, fit) => ({ cls, render, build, fit });
          // A page is left out only when its data is missing entirely (no IMDb scores at all, no reviews, no
          // director data…), since it would have nothing to show. Pages with thin-but-present data still play:
          // skipping those automatically is deliberately off until we've tested with real-looking data.
          const has = {
            rated: DATA.mpa.length > 0,
            decades: DATA.decades.length > 0, // no movie with a release year → no decades chart
            genres: DATA.genres.length > 0,
            genreScores: genreScoreRows(DATA).length === 1 || spread(genreScoreRows(DATA).map((g) => g.v)) > 0, // all tied → "best scores" means nothing
            themes: DATA.themes.length > 0,
            words: DATA.reviews.length > 0 && topReviewWords(DATA.reviews, 7).words.length > 0,
            directors: DATA.directors.length > 0,
            dirScores: dirRanked(DATA).length === 1 || spread(dirRanked(DATA).map((p) => p.avg)) > 0,
            actors: DATA.actors.length > 0,
            performances: actRanked(DATA).length >= 3 && spread(actRanked(DATA).map((p) => p.acting)) > 0,
            takes: DATA.takes.length === 2,
            grader: DATA.vsImdb != null,
            time: DATA.hours >= 1, // no runtimes at all → no "0 hours" pages
            report: spread(Object.values(DATA.subAvg)) >= 1, // every sub-rating averages the same → no teacher's pet
            slope: Math.max(0, ...Object.values(DATA.subSlope)) >= 0.1, // the overall score never moves → nothing moves it
            least: DATA.least.length > 0 && Math.round(DATA.avgOverall - DATA.least[0].score) >= 1, // "0 points below average. Ouch."
            bucket: DATA.bucket.count > 0 || DATA.bucket.picks.length > 0,
          };
          const iff = (cond, ...slides) => (cond ? slides : []);
          const SLIDES = [
            { cls: 's1', render: renderIntro, build: buildIntro, fit: fitIntro },
            // warm-up
            textSlide(TEXT.rewind),
            dataSlide('sf', renderFirst, buildFirst),
            dataSlide('s2', renderCount, buildCount, fitCount),
            ...iff(has.time, dataSlide('sc', renderConversions, buildConversions)),
            ...iff(has.rated, dataSlide('sr', renderRated, buildRated)),
            textSlide(TEXT.clock),
            dataSlide('sw', renderWhen, buildWhen),
            dataSlide('swh', renderWhere, buildWhere),
            ...iff(has.decades, dataSlide('sd', renderEra, buildEra)),
            // your taste
            ...iff(has.genres || has.themes, textSlide(TEXT.type)),
            ...iff(has.genres, dataSlide('s3', renderGenres, buildGenres)),
            ...iff(has.genreScores, dataSlide('sg', renderGenreScores, buildGenreScores)),
            ...iff(has.themes, dataSlide('sth', renderThemes, buildThemes)),
            // how you rate
            ...iff(has.report || has.slope, textSlide(TEXT.grader)),
            ...iff(has.report, dataSlide('srep', renderReport, buildReport)),
            ...iff(has.slope, dataSlide('smb smb3', renderSlope, buildSlope)),
            ...iff(has.words, textSlide(TEXT.typewriter), dataSlide('swd', renderWords, buildWords)),
            // the people
            ...iff(has.directors, textSlide(TEXT.crew), dataSlide('ppl sdr', renderDirectors, buildDirectors)),
            ...iff(has.directors && has.dirScores, dataSlide('ppl sdh', renderDirScores, buildDirScores)),
            ...iff(has.actors, textSlide(TEXT.cast), dataSlide('ppl sac', renderActors, buildActors)),
            ...iff(has.actors && has.performances, dataSlide('ppl sar', renderPerformances, buildPerformances)),
            // the movies
            ...iff(has.takes, textSlide(TEXT.heat), dataSlide('sh', renderTakes, buildTakes)), // its intro names the takes, so they go together
            ...iff(has.grader, dataSlide('sgr', renderGrader, buildGrader)),
            ...iff(has.least, dataSlide('slf', renderLeast, buildLeast)),
            textSlide(TEXT.spot),
            // top 3 only: the spotlight finds each one on the poster wall; #4 and #5 appear on the summary
            ...[2, 1, 0].map((k) => dataSlide('sm', (d) => renderWallMovie(d, k), (ctx) => buildWallMovie(ctx, k), fitMovie)),
            dataSlide('s4', renderTop, buildTop),
            dataSlide('saw', renderAwards, buildAwards),
            // big finish
            textSlide(TEXT.scan),
            dataSlide('sp', renderPersona, buildPersona),
            ...iff(has.bucket, textSlide(TEXT.next), dataSlide('sbk', renderBucket, buildBucket)),
            { cls: 'sfin', render: renderFinale, build: buildFinale },
          ];
          document.getElementById('wr-chrome').innerHTML = SLIDES.map(() => '<div class="bar"><div class="fill"></div></div>').join('');
          const fills = $$(document, '.fill');
          [DATA.first.poster, ...DATA.top.map((m) => m.poster), ...DATA.takes.map((t) => t.poster), ...WALL].forEach((src) => { new Image().src = src; });

          const live = new Set();
          let idx = -1, current = null;

          function destroy(ctx) {
            if (ctx.dead) return;
            ctx.dead = true;
            ctx.tl.kill();
            ctx.loops.forEach((t) => t && t.kill());
            if (ctx.prog) ctx.prog.kill();
            gsap.killTweensOf(ctx.el);
            gsap.killTweensOf(ctx.el.querySelectorAll('*'));
            (ctx.sounds || []).forEach((h) => h.stop());
            ctx.el.remove();
            live.delete(ctx);
          }

          function show(i, origin) {
            const def = SLIDES[i];
            const prevCtx = current;
            live.forEach((c) => { if (c !== prevCtx) destroy(c); });
            if (prevCtx) {
              if (prevCtx.prog) prevCtx.prog.kill();
              gsap.killTweensOf(prevCtx.el, 'clipPath');
              prevCtx.el.style.clipPath = '';
            }
            gsap.killTweensOf([flash, ring]);
            gsap.set(flash, { opacity: 0 });
            gsap.set(ring, { opacity: 0 });

            const el = document.createElement('section');
            el.className = 'slide ' + def.cls;
            el.innerHTML = def.render(DATA);
            deck.appendChild(el);
            autoFit(el); // before build, so anything a page measures sees the final text sizes
            if (def.fit) def.fit(el);
            fitPage(el);
            const iris = !!(prevCtx && origin && !REDUCE);
            const minDelay = iris ? 0.3 : 0.15;
            const ctx = { el, loops: [], tl: gsap.timeline({ delay: wrAudio ? wrAudio.beatDelay(minDelay) : minDelay }) };
            live.add(ctx);
            current = ctx;
            idx = i;
            if (iris) wrSfx(ctx, 'whoosh');
            def.build(ctx);

            fills.forEach((f, k) => { gsap.killTweensOf(f); gsap.set(f, { scaleX: k < i ? 1 : 0 }); });
            // the bar fills while the page plays in; it never moves you on (tap to go)
            ctx.prog = gsap.to(fills[i], { scaleX: 1, duration: Math.min(Math.max(ctx.tl.duration(), 1), 9), ease: 'none' });
            armNudge();

            if (!prevCtx) return;
            if (!iris) { destroy(prevCtx); return; }

            // iris wipe: the next slide opens in a circle from where you tapped
            const W = stage.clientWidth, H = stage.clientHeight;
            const R = 1.5 * Math.hypot(W, H) / Math.SQRT2;
            const circle = (pct) => `circle(${pct}% at ${origin.x}% ${origin.y}%)`;
            gsap.fromTo(el, { clipPath: circle(0) }, {
              clipPath: circle(150), duration: 0.95, ease: 'expo.inOut',
              onComplete: () => { el.style.clipPath = ''; destroy(prevCtx); },
            });
            gsap.to(prevCtx.el, { scale: 0.88, duration: 0.95, ease: 'expo.inOut' });
            gsap.set(ring, { left: origin.x / 100 * W, top: origin.y / 100 * H, xPercent: -50, yPercent: -50 });
            gsap.fromTo(ring, { width: 0, height: 0, opacity: 1 }, { width: 2 * R, height: 2 * R, duration: 0.95, ease: 'expo.inOut' });
            gsap.to(ring, { opacity: 0, duration: 0.3, delay: 0.65 });
          }

          function next(origin) { show(idx < SLIDES.length - 1 ? idx + 1 : 0, origin || CENTER); }
          function prev() { show(Math.max(0, idx - 1), null); }
          const gated = () => !!(current && current.tap && !current.rolled);

          // tap right = next, tap left = back, hold = pause. The intro waits for any tap.
          let holdTimer = 0, held = false;
          stage.addEventListener('pointerdown', (e) => {
            if (e.button > 0 || e.target.closest('.ui') || t10.classList.contains('open')) return;
            held = false;
            clearTimeout(holdTimer);
            holdTimer = setTimeout(() => { held = true; gsap.globalTimeline.pause(); stage.classList.add('is-held'); }, 220);
          });
          function release(e, navigate) {
            clearTimeout(holdTimer);
            if (held) { held = false; gsap.globalTimeline.resume(); stage.classList.remove('is-held'); return; }
            if (!navigate || idx < 0 || e.target.closest('.ui')) return;
            if (t10.classList.contains('open')) { closeTop10(); return; }
            const b = stage.getBoundingClientRect();
            const x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
            const origin = { x: x * 100, y: y * 100 };
            if (gated()) current.tap(origin);
            else if (x < 0.3) prev();
            else next(origin);
          }
          stage.addEventListener('pointerup', (e) => release(e, true));
          stage.addEventListener('pointercancel', (e) => release(e, false));
          stage.addEventListener('contextmenu', (e) => e.preventDefault());
          wrListen(document, 'keydown', (e) => {
            if (e.key === 'Escape' && t10.classList.contains('open')) { closeTop10(); return; }
            if (idx < 0 || t10.classList.contains('open')) return; // the Top 10 sheet is on top: Escape or a tap closes it
            // a clicked button (Top 10, mute) keeps focus: the arrows must still turn the page, only Space belongs to the button
            if (e.key === 'ArrowRight') { e.preventDefault(); if (gated()) current.tap(CENTER); else next(CENTER); }
            else if (e.key === 'ArrowLeft') { e.preventDefault(); if (!gated()) prev(); }
            else if (e.key === ' ' && !e.target.closest('.ui')) {
              e.preventDefault();
              if (gsap.globalTimeline.paused()) gsap.globalTimeline.resume(); else gsap.globalTimeline.pause();
            }
          });

          // ---------- top 10 sheet ----------
          const t10 = document.getElementById('wr-t10');
          const t10Title = document.getElementById('wr-t10-title');
          const t10List = document.getElementById('wr-t10-list');
          function openTop10(def) {
            t10Title.textContent = def.title;
            const max = def.kind === 'genres' ? def.rows[0][1] : 0;
            if (def.kind === 'people') {
              const v = def.value || 'n';
              t10List.innerHTML = def.rows.map((p, i) => {
                const val = v === 'n' ? `${p.n}<small>${noun(p.n, 'movie')}</small>` : v === 'avg' ? `${p.avg.toFixed(1)}<small>avg score</small>` : `${p.acting.toFixed(1)}<small>Acting</small>`;
                const sub = v === 'n' ? `<em>${p.avg.toFixed(1)}</em> avg score · ${p.hours} hrs` : `${p.n} ${noun(p.n, 'movie')}`;
                return `<li class="t10-row mv" style="animation-delay:${i * 45}ms"><span class="t10-rank">${i + 1}</span><img class="t10-thumb round" src="${esc(p.photo)}" alt=""><span class="t10-main"><span class="t10-name" data-fit="1">${esc(p.name)}</span><span class="t10-sub" data-fit="1">${sub}</span></span><span class="t10-val">${val}</span></li>`;
              }).join('');
              t10.classList.add('open');
              autoFit(t10List);
              gsap.globalTimeline.pause();
              return;
            }
            t10List.innerHTML = def.rows.map((row, i) => (def.kind === 'genres'
              ? `<li class="t10-row gn" style="animation-delay:${i * 45}ms"><span class="t10-rank">${i + 1}</span><span class="t10-main"><span class="t10-name" data-fit="1">${esc(row[0])}</span><span class="t10-bar"><i style="width:${(row[1] / max * 100).toFixed(1)}%"></i></span></span><span class="t10-val">${Math.round(row[1] / def.total * 100)}%<small>${row[1]} ${noun(row[1], 'movie')}</small></span></li>`
              : `<li class="t10-row mv" style="animation-delay:${i * 45}ms"><span class="t10-rank">${i + 1}</span><img class="t10-thumb" src="${esc(row.poster)}" alt=""><span class="t10-main"><span class="t10-name" data-fit="1">${esc(row.title)} <small>${row.year}</small></span><span class="t10-sub" data-fit="1">Top marks · <em>${esc(standout(row.subs).label)}</em> <b>${standout(row.subs).score}%</b></span></span><span class="t10-val">${row.score}%<span class="tt ${row.tier.toLowerCase()}">${esc(row.tier)}-Tier</span></span></li>`)).join('');
            t10.classList.add('open');
            autoFit(t10List);
            gsap.globalTimeline.pause();
          }
          function closeTop10() {
            if (!t10.classList.contains('open')) return;
            t10.classList.remove('open');
            gsap.globalTimeline.resume();
          }
          document.getElementById('wr-t10-close').addEventListener('click', closeTop10);
          stage.addEventListener('click', (e) => {
            if (e.target.closest('[data-top10]') && current && current.top10 && !t10.classList.contains('open')) openTop10(current.top10);
          });

          // ---------- tap reminder ----------
          // Every page waits for a tap. After 15 s without one, a little hand taps in the corner (on the first page too).
          // Any touch or key hides it and restarts the 15 s; the last page has nowhere to go, so it never shows there.
          // It runs on GSAP's clock, so it also waits while a sheet is open or the story is held.
          const NUDGE_AFTER = 15;
          const nudge = document.getElementById('wr-nudge'), nudgeTxt = document.getElementById('wr-nudge-txt');
          const nudgeHand = $(nudge, '.nudge-hand svg'), nudgeRing = $(nudge, '.nudge-ring');
          let nudgeTimer = null, nudgeTl = null;
          function hideNudge() {
            if (nudgeTl) { nudgeTl.kill(); nudgeTl = null; }
            gsap.set(nudge, { autoAlpha: 0 });
          }
          function armNudge() {
            hideNudge();
            if (nudgeTimer) nudgeTimer.kill();
            nudgeTimer = idx >= 0 && idx < SLIDES.length - 1 ? gsap.delayedCall(NUDGE_AFTER, showNudge) : null;
          }
          function showNudge() {
            nudgeTxt.textContent = idx === 0 ? 'Tap to start' : 'Tap to continue';
            const W = stage.clientWidth;
            nudgeTl = gsap.timeline();
            nudgeTl.fromTo(nudge, { autoAlpha: 0, y: -W * 0.04 }, { autoAlpha: 1, y: 0, duration: 0.55, ease: 'back.out(2)' });
            if (REDUCE) return;
            const tap = gsap.timeline({ repeat: -1, repeatDelay: 0.7 });
            tap.to(nudgeHand, { y: W * 0.009, scale: 0.88, transformOrigin: '45% 20%', duration: 0.16, ease: 'power2.in' })
              .fromTo(nudgeRing, { scale: 0.4, opacity: 1 }, { scale: 2.1, opacity: 0, duration: 0.75, ease: 'power2.out', immediateRender: false }, 0.14)
              .to(nudgeHand, { y: 0, scale: 1, duration: 0.45, ease: 'back.out(3)' }, 0.16);
            nudgeTl.add(tap, 0.5);
          }
          stage.addEventListener('pointerdown', armNudge, true);
          wrListen(document, 'keydown', armNudge, true);

          // ---------- close ----------
          // Leaves Wrapped (back to wherever they opened it from).
          document.getElementById('wr-close-btn').addEventListener('click', () => hooks.close());
          const muteBtn = document.getElementById('wr-mute-btn');
          const SOUND_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="spk" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>';
          const SOUND_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="spk" d="M4 9h4l5-4v14l-5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>';
          function paintMute() {
            const off = !wrAudio || wrAudio.isMuted();
            muteBtn.innerHTML = off ? SOUND_OFF : SOUND_ON;
            muteBtn.setAttribute('aria-pressed', String(off));
            muteBtn.setAttribute('aria-label', off ? 'Turn sound on' : 'Mute');
          }
          function toggleMute() {
            if (!wrAudio) return;
            wrAudio.unlock();
            wrAudio.setMuted(!wrAudio.isMuted());
            paintMute();
          }
          if (wrAudio) muteBtn.addEventListener('click', toggleMute);
          else muteBtn.hidden = true;
          paintMute();
          wrListen(document, 'keydown', (e) => { if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey) toggleMute(); });
          stage.addEventListener('pointerdown', () => { if (wrAudio) wrAudio.unlock(); }, true);

          // rebuild the current slide if the screen size really changes (rotation, window resize)
          let lastW = 0;
          const wrResize = new ResizeObserver(() => {
            const w = stage.clientWidth;
            if (lastW && idx >= 0 && Math.abs(w - lastW) > 40) show(idx, null);
            lastW = w;
          }).observe(stage);

          // film grain: light, so it adds texture without fuzzing the text
          const grain = document.getElementById('wr-grain');
          const gx = grain.getContext('2d');
          const GW = 160, GH = 284;
          grain.width = GW;
          grain.height = GH;
          const noise = Array.from({ length: 6 }, () => {
            const img = gx.createImageData(GW, GH), a = img.data;
            for (let p = 0; p < a.length; p += 4) { const v = (Math.random() * 255) | 0; a[p] = a[p + 1] = a[p + 2] = v; a[p + 3] = 255; }
            return img;
          });
          gx.putImageData(noise[0], 0, 0);
          if (!REDUCE) {
            let gi = 0, gt = 0;
            wrTicker(() => { if (++gt % 4) return; gi = (gi + 1) % noise.length; gx.putImageData(noise[gi], 0, 0); });
          }

          // closing Wrapped: stop everything this player started outside its own markup
          function wrDestroyAll() {
            wrDead = true;
            try { if (nudgeTimer) nudgeTimer.kill(); hideNudge(); } catch (_) { /* already gone */ }
            clearTimeout(holdTimer);
            live.forEach((c) => destroy(c));
            wrListeners.forEach(([t, ev, fn, opt]) => t.removeEventListener(ev, fn, opt));
            wrTickers.forEach((fn) => gsap.ticker.remove(fn));
            try { wrResize.disconnect(); } catch (_) { /* already gone */ }
            gsap.killTweensOf(fills);
            gsap.killTweensOf([flash, ring]);
            gsap.globalTimeline.resume(); // a hold or the Top 10 sheet may have paused every animation
          }

          // start once the display fonts are in, so nothing reflows mid-animation
          const start = () => { if (wrDead) return; stage.focus({ preventScroll: true }); show(0, null); };
          Promise.race([
            Promise.all([document.fonts.load('400 100px Anton'), document.fonts.load('900 100px Archivo'), document.fonts.load('600 100px Archivo'), document.fonts.load('400 100px "Permanent Marker"'), document.fonts.load('400 100px "Special Elite"')]),
            new Promise((res) => setTimeout(res, 2500)),
          ]).then(start, start);

          return { destroy: wrDestroyAll };

        }

        // ---------- sound: the music loop + sound effects ----------
        // One audio setup for the whole session, created on the tap that opens Wrapped (phones only
        // allow sound after a tap). It follows the phone's silent switch (decided): on an iPhone set to
        // silent there's no sound, and the mute button beside the X turns sound off/on otherwise.
        // ⚠️ Do NOT bring back a looping "silent" <audio> element to get around the switch: the old one
        // was 0 seconds long, so the browser restarted it ~78,000 times a second and pinned several CPU
        // cores for as long as Wrapped was open.
        //
        // Music: a simple lo-fi backing track MADE IN CODE (wrappedRenderBacktrack below), so there's no
        // file to download, decode or license. It's 8 bars at 100 BPM in F minor and loops with no gap.
        // (A downloaded song was tried first; it loaded fine in every test but stayed silent on
        // Landon's machine for reasons never found, so it was replaced by this.)
        // The story's animations are timed to the same 100 BPM grid, and each page starts on the next
        // beat (beatDelay), so the big hits land on the music.
        //
        // Sound effects are all made in code too; each one is tied to its animation moment by the
        // page's timeline (wrSfx in the player), and long ones stop when the page goes.
        const WRAPPED_BEAT = 0.6;               // 100 BPM
        const WRAPPED_MUSIC_VOL = 0.55;         // music sits under the sound effects
        const WRAPPED_MUTE_KEY = 'ct_wrapped_muted';
        let wrappedAudio = null;

        // The backing track: 8 bars of soft lo-fi (electric-piano chords, bass, light swung drums) at
        // 100 BPM in F minor, returned as raw mono samples. Pure arithmetic (no browser features), so it
        // can be checked outside the app. Built ONCE per visit, in a fraction of a second, then looped by
        // the browser at no further cost. Anything still ringing at the end wraps round to the start,
        // so the loop has no seam. Beat 1 is the very first sample, so the beat grid starts at 0.
        function wrappedRenderBacktrack(sampleRate, beat) {
            const sr = sampleRate, BARS = 8, N = Math.round(BARS * 4 * beat * sr);
            const out = new Float32Array(N);
            let seed = 0x2f6b9d1; // fixed, so the track sounds the same every time
            const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
            const TBL = 4096, SIN = new Float32Array(TBL + 1); // sine lookup: far cheaper than Math.sin per sample
            for (let i = 0; i <= TBL; i++) SIN[i] = Math.sin((i / TBL) * 2 * Math.PI);
            const sin = (ph) => { const x = (ph - Math.floor(ph)) * TBL, i = x | 0; return SIN[i] + (SIN[i + 1] - SIN[i]) * (x - i); };
            const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
            const at = (beats) => Math.round(beats * beat * sr);
            const add = (i, v) => { out[i % N] += v; };

            // keys: a chord on beat 1 of every bar and a lighter one on the "and" of 3; two bars per chord
            const CHORDS = [[53, 56, 60, 63], [49, 53, 56, 60], [51, 56, 60, 63], [51, 55, 58, 61]]; // Fm7, D♭maj7, A♭, E♭7
            function keyNote(start, len, f, vel) {
                const rel = Math.round(0.12 * sr), atk = 0.006 * sr;
                const body = Math.exp(-1 / (0.55 * sr)), shine = Math.exp(-1 / (0.18 * sr));
                let b = 1, s = 1;
                for (let k = 0; k < len + rel; k++) {
                    const t = k / sr;
                    let env = (k < atk ? k / atk : 1) * (0.3 + 0.7 * b);
                    if (k >= len) env *= 1 - (k - len) / rel;
                    const v = sin(f * t) + 0.5 * sin(f * 1.0018 * t) + s * (0.22 * sin(2 * f * t) + 0.07 * sin(3 * f * t));
                    add(start + k, v * env * vel);
                    b *= body; s *= shine;
                }
            }
            const strikes = [];
            for (let bar = 0; bar < BARS; bar++) {
                const ch = CHORDS[Math.floor(bar / 2) % CHORDS.length];
                strikes.push({ at: at(bar * 4), ch, vel: 1 }, { at: at(bar * 4 + 2.5), ch, vel: 0.55 });
            }
            strikes.forEach((st, i) => {
                const next = i + 1 < strikes.length ? strikes[i + 1].at : N + strikes[0].at;
                st.ch.forEach((m, v) => keyNote(st.at + Math.round(v * 0.012 * sr), next - st.at, hz(m), 0.085 * st.vel * (0.92 + 0.16 * rand())));
            });

            // bass: the chord's root under each bar, with its octave so small speakers still carry it
            const ROOTS = [41, 37, 44, 39]; // F2, D♭2, A♭2, E♭2
            for (let bar = 0; bar < BARS; bar++) {
                const f = hz(ROOTS[Math.floor(bar / 2) % ROOTS.length]), start = at(bar * 4), len = at(4) - Math.round(0.03 * sr);
                const rel = Math.round(0.05 * sr), atk = 0.01 * sr, d = Math.exp(-1 / (0.9 * sr));
                let e = 1;
                for (let k = 0; k < len + rel; k++) {
                    const t = k / sr;
                    let env = (k < atk ? k / atk : 1) * (0.45 + 0.55 * e);
                    if (k >= len) env *= 1 - (k - len) / rel;
                    add(start + k, 0.34 * env * (sin(f * t) + 0.3 * sin(2 * f * t)));
                    e *= d;
                }
            }

            // drums on an 8th-note grid; the off-beats land a little late for a laid-back swing
            const eighth = (bar, e) => at(bar * 4 + e / 2 + (e % 2 ? 0.08 : 0));
            function kick(start, vel) {
                const len = Math.round(0.32 * sr), d = Math.exp(-1 / (0.11 * sr)), clickLen = 0.004 * sr;
                let ph = 0, amp = 1;
                for (let k = 0; k < len; k++) {
                    ph += (48 + 72 * Math.exp(-k / sr / 0.035)) / sr;
                    const click = k < clickLen ? (rand() * 2 - 1) * 0.35 * (1 - k / clickLen) : 0;
                    add(start + k, (sin(ph) * amp + click) * vel);
                    amp *= d;
                }
            }
            function snare(start, vel) {
                const len = Math.round(0.22 * sr);
                const a1 = 1 - Math.exp(-2 * Math.PI * 4200 / sr), a2 = 1 - Math.exp(-2 * Math.PI * 900 / sr);
                const nd = Math.exp(-1 / (0.06 * sr)), td = Math.exp(-1 / (0.03 * sr));
                let l1 = 0, l2 = 0, ne = 1, te = 1, ph = 0;
                for (let k = 0; k < len; k++) {
                    const n = rand() * 2 - 1;
                    l1 += a1 * (n - l1); l2 += a2 * (n - l2); ph += 190 / sr;
                    add(start + k, ((l1 - l2) * 1.6 * ne + 0.5 * sin(ph) * te) * vel);
                    ne *= nd; te *= td;
                }
            }
            function hat(start, vel) {
                const len = Math.round(0.05 * sr), a = 1 - Math.exp(-2 * Math.PI * Math.min(7000, sr * 0.4) / sr), d = Math.exp(-1 / (0.012 * sr));
                let lp = 0, env = 1;
                for (let k = 0; k < len; k++) { const n = rand() * 2 - 1; lp += a * (n - lp); add(start + k, (n - lp) * env * vel); env *= d; }
            }
            for (let bar = 0; bar < BARS; bar++) {
                for (let e = 0; e < 8; e++) {
                    const t = eighth(bar, e);
                    if (e === 0 || e === 5) kick(t, 0.7);
                    if (e === 2 || e === 6) snare(t, 0.3);
                    hat(t, (e % 2 ? 0.065 : 0.11) * (0.85 + 0.3 * rand()));
                }
            }

            // level it to match the old song: about -18 dB average, peaks no higher than -3 dB
            let peak = 0, sum = 0;
            for (let i = 0; i < N; i++) { const v = out[i]; sum += v * v; if (Math.abs(v) > peak) peak = Math.abs(v); }
            const rms = Math.sqrt(sum / N);
            if (peak > 0) { const g = Math.min(0.126 / rms, 0.7 / peak); for (let i = 0; i < N; i++) out[i] *= g; }
            return out;
        }

        // A fire burning (the hottest-takes page): a low roar, crackles, sputters and the odd pop, as raw mono
        // samples that loop with no seam. Pure arithmetic like the backtrack (checkable outside the app), built
        // once per visit and then looped by the browser for as long as the page is up.
        function wrappedRenderFire(sampleRate, seconds = 6) {
            const sr = sampleRate, N = Math.round(seconds * sr), out = new Float32Array(N);
            let seed = 0x5eed1e; // fixed, so the fire sounds the same every time
            const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
            const TAU = 2 * Math.PI;
            const add = (i, v) => { out[((i % N) + N) % N] += v; }; // anything past the end wraps to the start

            // the roar: noise through two soft low-passes, breathing slowly. The noise repeats every N samples and
            // the filters go round twice, so the end flows straight into the start (no click at the loop).
            const white = new Float32Array(N);
            for (let i = 0; i < N; i++) white[i] = rand() * 2 - 1;
            const a1 = 1 - Math.exp(-TAU * 320 / sr), a2 = 1 - Math.exp(-TAU * 760 / sr);
            const breath = (i) => 0.7 + 0.17 * Math.sin(TAU * 2 * i / N + 0.7) + 0.1 * Math.sin(TAU * 5 * i / N + 2.1) + 0.05 * Math.sin(TAU * 13 * i / N); // whole cycles per loop
            let l1 = 0, l2 = 0, sq = 0;
            for (let pass = 0; pass < 2; pass++) {
                for (let i = 0; i < N; i++) {
                    l1 += a1 * (white[i] - l1); l2 += a2 * (l1 - l2);
                    if (pass) { out[i] = l2 * breath(i); sq += out[i] * out[i]; }
                }
            }
            const roarG = 0.04 / Math.sqrt(sq / N); // the roar sits low (about -28 dB) under the crackles
            for (let i = 0; i < N; i++) out[i] *= roarG;

            // a crackle: a tiny snap of noise, bright (each sample minus the last) and gone in a few milliseconds
            function crackle(at, amp) {
                const len = Math.round(sr * (0.0015 + rand() * 0.006)), tau = sr * (0.0004 + rand() * 0.0016);
                let prev = 0;
                for (let k = 0; k < len; k++) { const n = rand() * 2 - 1; add(at + k, (n - prev * 0.6) * amp * Math.exp(-k / tau)); prev = n; }
            }
            // a pop: a knot of wood bursting, a dull knock under a snap
            function pop(at, amp) {
                const f = 120 + rand() * 160, len = Math.round(sr * 0.06), tau = sr * 0.012;
                for (let k = 0; k < len; k++) add(at + k, Math.sin(TAU * f * k / sr) * amp * Math.exp(-k / tau));
                crackle(at, amp * 1.3);
            }
            let t = 0;
            while (t < seconds) {
                t += -Math.log(1 - rand()) / 11; // about 11 crackles a second, at random
                const at = Math.round(t * sr), big = Math.pow(rand(), 4); // mostly small, now and then a loud one
                crackle(at, 0.05 + 0.38 * big);
                if (rand() < 0.22) { // a sputter: a few more snaps right behind it
                    for (let k = 0, n = 2 + Math.floor(rand() * 3), d = 0; k < n; k++) { d += 0.006 + rand() * 0.02; crackle(at + Math.round(d * sr), (0.03 + 0.12 * rand()) * (1 - k / (n + 1))); }
                }
                if (rand() < 0.07) pop(at + Math.round(rand() * 0.05 * sr), 0.12 + 0.2 * rand());
            }

            let peak = 0;
            for (let i = 0; i < N; i++) if (Math.abs(out[i]) > peak) peak = Math.abs(out[i]);
            if (peak > 0.6) { const g = 0.6 / peak; for (let i = 0; i < N; i++) out[i] *= g; } // peaks no higher than about -4.4 dB
            return out;
        }

        function wrappedAudioSession() {
            if (wrappedAudio) { wrappedAudio.unlock(); return wrappedAudio; }
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            let ctx;
            try { ctx = new AC(); } catch (_) { return null; }

            const out = ctx.createGain();              // mute
            const limiter = ctx.createDynamicsCompressor(); // never clips, even when everything hits at once
            limiter.threshold.value = -8; limiter.knee.value = 6; limiter.ratio.value = 10;
            limiter.attack.value = 0.003; limiter.release.value = 0.18;
            out.connect(limiter).connect(ctx.destination);
            const musicBus = ctx.createGain();         // fades + ducking
            musicBus.gain.value = 0;
            musicBus.connect(out);
            const fxBus = ctx.createGain();
            fxBus.gain.value = 0.9;
            fxBus.connect(out);

            let muted = false;
            try { muted = localStorage.getItem(WRAPPED_MUTE_KEY) === '1'; } catch (_) {}
            out.gain.value = muted ? 0 : 1;

            // white noise, made once and reused by every noisy sound
            const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
            const nd = noise.getChannelData(0);
            for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

            // wake the audio up; must run inside a tap, since browsers start it paused until the user taps
            function unlock() {
                if (ctx.state !== 'running') ctx.resume().catch(() => {});
            }

            // ---- music ----
            let bufferPromise = null, src = null, origin = 0, playing = false, suspendTimer = 0;
            function loadMusic() {
                if (!bufferPromise) {
                    // built on the next tick, so the "Rolling the film…" screen paints first; it goes into
                    // the browser the same way as the effects' noise above
                    bufferPromise = new Promise((res) => setTimeout(res, 0))
                        .then(() => {
                            const data = wrappedRenderBacktrack(ctx.sampleRate, WRAPPED_BEAT);
                            const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
                            buf.getChannelData(0).set(data);
                            setTimeout(() => { try { fireBuffer(); } catch (_) {} }, 0); // the fire's loop too, well before its page
                            return buf;
                        })
                        .catch((err) => { bufferPromise = null; try { emitLog('warn', `Wrapped music failed: ${String(err?.message || err)}`); } catch (_) {} return null; });
                }
                return bufferPromise;
            }
            async function startMusic() {
                clearTimeout(suspendTimer);
                unlock();
                const buf = await loadMusic();
                if (!buf || playing || !wrappedIsOpen) return;
                playing = true;
                src = ctx.createBufferSource();
                src.buffer = buf;
                src.loop = true; // the whole 8-bar track repeats; it was built to join up seamlessly
                src.connect(musicBus);
                const now = ctx.currentTime;
                origin = now + 0.05;
                src.start(origin);
                // plain straight-line fade in (the simplest volume change, same in every browser)
                musicBus.gain.cancelScheduledValues(now);
                musicBus.gain.setValueAtTime(0, now);
                musicBus.gain.linearRampToValueAtTime(WRAPPED_MUSIC_VOL, origin + 2.4);
            }
            function stopMusic() {
                const t = ctx.currentTime;
                musicBus.gain.cancelScheduledValues(t);
                musicBus.gain.setValueAtTime(musicBus.gain.value, t);
                musicBus.gain.linearRampToValueAtTime(0, t + 0.6);
                const s = src;
                src = null;
                playing = false;
                if (s) { try { s.stop(t + 0.65); } catch (_) {} }
                clearTimeout(suspendTimer);
                suspendTimer = setTimeout(() => { if (!wrappedIsOpen) ctx.suspend().catch(() => {}); }, 800);
            }
            // briefly lower the music under a big moment, then glide back
            function duck(depth = 0.5, seconds = 1.5) {
                if (!playing) return;
                const t = ctx.currentTime, low = WRAPPED_MUSIC_VOL * (1 - depth);
                musicBus.gain.cancelScheduledValues(t);
                musicBus.gain.setValueAtTime(musicBus.gain.value, t);
                musicBus.gain.linearRampToValueAtTime(low, t + 0.12);
                musicBus.gain.setValueAtTime(low, t + seconds);
                musicBus.gain.linearRampToValueAtTime(WRAPPED_MUSIC_VOL, t + seconds + 0.6);
            }
            // how long to wait so something starting at least `min` seconds from now starts on a beat
            function beatDelay(min) {
                if (!playing) return min;
                const lat = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
                const now = ctx.currentTime - lat, base = origin;
                if (now < base) return Math.max(min, base - now);
                const k = Math.ceil((now + min - base) / WRAPPED_BEAT);
                return base + k * WRAPPED_BEAT - now;
            }
            function setMuted(on) {
                muted = !!on;
                try { localStorage.setItem(WRAPPED_MUTE_KEY, muted ? '1' : '0'); } catch (_) {}
                const t = ctx.currentTime;
                out.gain.cancelScheduledValues(t);
                out.gain.setValueAtTime(out.gain.value, t);
                out.gain.linearRampToValueAtTime(muted ? 0 : 1, t + 0.15);
            }

            // ---- sound effects (all made in code) ----
            let into = fxBus; // the current effect's own voice (set by sfx below)
            const vary = (x, amt = 0.04) => x * (1 + (Math.random() * 2 - 1) * amt);  // so repeats don't sound robotic
            function gainEnv(t, attack, peak, decay, dest = into) {
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.0001, t);
                g.gain.exponentialRampToValueAtTime(peak, t + attack);
                g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
                g.connect(dest);
                return g;
            }
            // the fire's loop, built from wrappedRenderFire the first time it's needed (or ahead of time, after the music)
            let fireBuf = null;
            function fireBuffer() {
                if (!fireBuf) {
                    const data = wrappedRenderFire(ctx.sampleRate);
                    fireBuf = ctx.createBuffer(1, data.length, ctx.sampleRate);
                    fireBuf.getChannelData(0).set(data);
                }
                return fireBuf;
            }
            // a concert hall (the timpani's): decaying, slightly darkened noise as a reverb impulse, made the first time it's needed
            let hallBuf = null;
            function hallBuffer() {
                if (!hallBuf) {
                    hallBuf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 1.8), ctx.sampleRate);
                    const d = hallBuf.getChannelData(0);
                    let y = 0;
                    for (let i = 0; i < d.length; i++) { y += 0.35 * ((Math.random() * 2 - 1) - y); d[i] = y * Math.exp(-6.9 * i / d.length); }
                }
                return hallBuf;
            }
            // a node to play into: straight through to the current effect, plus `wet` of it through the hall
            function inHall(wet) {
                const n = ctx.createGain(), cv = ctx.createConvolver(), w = ctx.createGain();
                cv.buffer = hallBuffer();
                w.gain.value = wet;
                n.connect(into);
                n.connect(cv).connect(w).connect(into);
                return n;
            }
            function noiseInto(dest, t, dur, filterType, freq, q = 0.8) {
                const s = ctx.createBufferSource();
                s.buffer = noise;
                s.loop = true;
                const f = ctx.createBiquadFilter();
                f.type = filterType; f.frequency.value = freq; f.Q.value = q;
                s.connect(f).connect(dest);
                s.start(t, Math.random() * 1.5);
                s.stop(t + dur + 0.05);
                return { s, f };
            }
            function tone(dest, type, f0, f1, t, dur) {
                const o = ctx.createOscillator();
                o.type = type;
                o.frequency.setValueAtTime(f0, t);
                if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
                o.connect(dest);
                o.start(t);
                o.stop(t + dur + 0.05);
                return o;
            }
            const SFX = {
                whoosh(t, o) {
                    // air rushing past; o.dur stretches it into a slower swell (default 0.5 s)
                    const d = o.dur || 0.5;
                    const g = gainEnv(t, d * 0.32, 0.4 * (o.level || 1), d * 0.64);
                    const { f } = noiseInto(g, t, d, 'bandpass', 300, 1.1);
                    f.frequency.exponentialRampToValueAtTime(vary(2400, 0.1), t + d * 0.8);
                },
                tick(t) { tone(gainEnv(t, 0.002, 0.09, 0.025), 'square', vary(2200), 0, t, 0.03); },
                click(t) {
                    // the spotlight moving onto a poster: one soft, wooden click
                    noiseInto(gainEnv(t, 0.001, 0.16, 0.018), t, 0.03, 'bandpass', vary(3200, 0.06), 1.4);
                    tone(gainEnv(t, 0.001, 0.07, 0.03), 'triangle', vary(1500, 0.05), 900, t, 0.04);
                },
                ticks(t, o) {
                    // a counter rolling: fast at first, slowing to a stop (like the number easing in)
                    const dur = Math.max(0.3, o.dur || 1), n = Math.round(10 + dur * 6);
                    for (let k = 0; k < n; k++) SFX.tick(t + dur * (1 - Math.pow(1 - k / n, 0.5)) );
                },
                pop(t) {
                    tone(gainEnv(t, 0.004, 0.32, 0.1), 'sine', vary(720, 0.08), 170, t, 0.11);
                    noiseInto(gainEnv(t, 0.002, 0.05, 0.03), t, 0.04, 'highpass', 3000);
                },
                thud(t) {
                    tone(gainEnv(t, 0.004, 0.45, 0.32), 'sine', 150, 42, t, 0.36);
                    noiseInto(gainEnv(t, 0.003, 0.22, 0.14), t, 0.18, 'lowpass', 500);
                },
                clap(t) {
                    // the clapperboard: two wooden snaps a hair apart, with a little body
                    [0, 0.014].forEach((d, k) => noiseInto(gainEnv(t + d, 0.001, k ? 0.5 : 0.7, 0.07), t + d, 0.09, 'bandpass', vary(2300, 0.06), 0.9));
                    tone(gainEnv(t, 0.002, 0.25, 0.06), 'triangle', 260, 120, t, 0.08);
                },
                projector(t, o) {
                    // film running through a projector: fluttering noise + a low motor hum
                    const dur = o.dur || 2.6;
                    const g = ctx.createGain();
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.exponentialRampToValueAtTime(0.1, t + 0.4);
                    g.gain.setValueAtTime(0.1, t + dur - 0.6);
                    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
                    g.connect(into);
                    const flutter = ctx.createGain();
                    flutter.gain.value = 0.5;
                    const lfo = ctx.createOscillator(), lfoAmt = ctx.createGain();
                    lfo.type = 'square'; lfo.frequency.value = 24; lfoAmt.gain.value = 0.45;
                    lfo.connect(lfoAmt).connect(flutter.gain);
                    lfo.start(t); lfo.stop(t + dur + 0.05);
                    flutter.connect(g);
                    noiseInto(flutter, t, dur, 'bandpass', 1400, 0.7);
                    tone(g, 'sine', 55, 0, t, dur);
                },
                scribble(t, o) {
                    // a felt pen dragging across paper: scratchy noise with a shaky hand
                    const dur = o.dur || 0.8;
                    const g = ctx.createGain();
                    g.connect(into);
                    g.gain.setValueAtTime(0.0001, t);
                    for (let k = 0, step = 0.035; k * step < dur; k++) g.gain.linearRampToValueAtTime(0.08 + Math.random() * 0.22, t + k * step + 0.01);
                    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
                    noiseInto(g, t, dur + 0.05, 'bandpass', vary(3600, 0.08), 1.6);
                },
                type(t) {
                    noiseInto(gainEnv(t, 0.001, 0.22, 0.03), t, 0.04, 'highpass', 2200);
                    tone(gainEnv(t, 0.001, 0.06, 0.02), 'square', vary(1300, 0.1), 0, t, 0.03);
                },
                bell(t) {
                    tone(gainEnv(t, 0.003, 0.16, 1.4), 'sine', 2093, 0, t, 1.45);
                    tone(gainEnv(t, 0.003, 0.07, 0.9), 'sine', 3136, 0, t, 0.95);
                },
                flash(t, o) {
                    // a camera: shutter click + the flash's little whine
                    const lv = o.level || 1;
                    [0, 0.03].forEach((d) => noiseInto(gainEnv(t + d, 0.001, 0.22 * lv, 0.025), t + d, 0.04, 'highpass', vary(4200, 0.08)));
                    tone(gainEnv(t, 0.01, 0.035 * lv, 0.12), 'sine', vary(3200, 0.06), 6400, t, 0.14);
                },
                envelope(t, o) {
                    // "the envelope, please…": a timpani roll in a concert hall that builds while the spotlight swings in,
                    // then a big timpani hit + a crash as it lands on the words. Picked by ear from five rendered samples
                    // (2026-12-04); the part gains below reproduce that sample's levels.
                    const dur = o.dur || 1.3;
                    const kettle = (bus) => { // the drum: five resonant modes of a timpani tuned to G (98 Hz)
                        const head = ctx.createGain();
                        [[1, 90, 60], [1.5, 90, 35], [2, 80, 25], [2.5, 70, 15], [3, 60, 9]].forEach(([r, q, g]) => {
                            const b = ctx.createBiquadFilter(), gg = ctx.createGain();
                            b.type = 'bandpass'; b.frequency.value = 98 * r; b.Q.value = q; gg.gain.value = g;
                            head.connect(b).connect(gg).connect(bus);
                        });
                        return head;
                    };
                    const mallet = (head, bus, at, L) => { // a soft felt mallet: it sets the drum ringing, plus a little thump
                        noiseInto(gainEnv(at, 0.002, L, 0.012, head), at, 0.02, 'lowpass', 700, 0.7);
                        noiseInto(gainEnv(at, 0.002, 0.05 * L, 0.04, bus), at, 0.06, 'lowpass', 300, 0.7);
                    };
                    const part = (gain, wet) => { const g = ctx.createGain(); g.gain.value = gain; g.connect(inHall(wet)); return g; };
                    // the roll: 14 strokes a second speeding up to 18, swelling, hands alternating
                    const roll = part(2.35, 0.35), rollHead = kettle(roll);
                    for (let at = 0, n = 0; at < dur; n++) {
                        const p = at / dur, L = (0.25 + 0.75 * p * p) * (n % 2 ? 0.82 : 1) * (0.9 + Math.random() * 0.2);
                        mallet(rollHead, roll, t + at, L);
                        at += 1 / (14 + 4 * p);
                    }
                    const hit = part(0.95, 0.35);
                    mallet(kettle(hit), hit, t + dur, 3);
                    // the crash: six detuned square waves (a metallic shimmer) + a hiss
                    const crash = part(0.48, 0.2), hp = ctx.createBiquadFilter();
                    hp.type = 'highpass'; hp.frequency.value = 6500;
                    hp.connect(gainEnv(t + dur, 0.002, 0.35, 1.7, crash));
                    [205.3, 304.4, 369.6, 522.7, 540, 800].forEach((f) => {
                        const os = ctx.createOscillator();
                        os.type = 'square'; os.frequency.value = f;
                        os.connect(hp); os.start(t + dur); os.stop(t + dur + 1.8);
                    });
                    noiseInto(gainEnv(t + dur, 0.002, 0.25, 1.9, crash), t + dur, 2, 'highpass', 5000, 0.5);
                },
                tada(t) {
                    // the spotlight lands on your movie: a party popper, a crash cymbal, a warm major chord and a
                    // run of bells climbing up it (A♭ major, the music's relative major), then confetti settling
                    noiseInto(gainEnv(t, 0.001, 0.5, 0.05), t, 0.07, 'bandpass', 2400, 0.6);           // pop!
                    noiseInto(gainEnv(t, 0.003, 0.2, 1.8), t, 1.9, 'highpass', 6000, 0.5);             // crash
                    [207.65, 261.63, 311.13, 415.3].forEach((f) => tone(gainEnv(t, 0.02, 0.06, 1.3), 'triangle', f, 0, t, 1.35));
                    [830.6, 1046.5, 1244.5, 1661.2, 2093, 2489].forEach((f, k) => {
                        const at = t + 0.05 + k * 0.055;
                        tone(gainEnv(at, 0.003, 0.09, 0.9), 'sine', f, 0, at, 0.95);
                        tone(gainEnv(at, 0.003, 0.025, 0.35), 'sine', f * 2, 0, at, 0.4);
                    });
                    for (let k = 0; k < 40; k++) {
                        const at = t + 0.08 + Math.pow(Math.random(), 1.6) * 1.1;
                        noiseInto(gainEnv(at, 0.001, 0.03 + Math.random() * 0.05, 0.02), at, 0.03, 'bandpass', 4500 + Math.random() * 3500, 1.5);
                    }
                },
                rip(t) {
                    // tearing an envelope open
                    const g = ctx.createGain();
                    g.connect(into);
                    g.gain.setValueAtTime(0.0001, t);
                    for (let k = 0; k < 12; k++) g.gain.linearRampToValueAtTime(0.15 + Math.random() * 0.4, t + k * 0.03 + 0.01);
                    g.gain.linearRampToValueAtTime(0.0001, t + 0.4);
                    const { f } = noiseInto(g, t, 0.42, 'bandpass', 900, 2.5);
                    f.frequency.exponentialRampToValueAtTime(3200, t + 0.38);
                },
                scan(t, o) {
                    const dur = o.dur || 1;
                    const g = gainEnv(t, 0.08, 0.14, dur);
                    const osc = tone(g, 'sine', 280, 1300, t, dur);
                    const lfo = ctx.createOscillator(), amt = ctx.createGain();
                    lfo.frequency.value = 14; amt.gain.value = 60;
                    lfo.connect(amt).connect(osc.frequency);
                    lfo.start(t); lfo.stop(t + dur + 0.05);
                },
                analyze(t, o) {
                    // "what kind of movie fan are you": soft computer blips in the music's key as the scanner reads
                    // the page, climbing as it goes, then a two-note "done" when the line reaches the bottom
                    const dur = o.dur || 1.8, notes = [698.5, 830.6, 932.3, 1046.5, 1244.5, 1396.9]; // F minor pentatonic
                    const n = Math.round(dur / 0.19);
                    for (let k = 0; k < n; k++) {
                        const at = t + 0.05 + k * (dur - 0.15) / n;
                        const up = Math.min(notes.length - 1, Math.floor((k / n) * 3) + Math.floor(Math.random() * 3));
                        tone(gainEnv(at, 0.003, 0.06, 0.09), 'sine', notes[up], 0, at, 0.1);
                    }
                    [[1046.5, 0], [1396.9, 0.09]].forEach(([f, d]) => tone(gainEnv(t + dur + d, 0.004, 0.08, 0.6), 'sine', f, 0, t + dur + d, 0.65));
                },
                chime(t) {
                    // the reveal: a quick rising sparkle in F minor's relative major (A♭)
                    [830.6, 1046.5, 1244.5, 1661.2].forEach((f, k) => tone(gainEnv(t + k * 0.07, 0.004, 0.13, 1.1), 'sine', f, 0, t + k * 0.07, 1.15));
                },
                applause(t, o) {
                    // a crowd: lots of little claps, swelling then dying down
                    const dur = o.dur || 3.5, n = 90;
                    for (let k = 0; k < n; k++) {
                        const p = Math.random(), at = t + p * dur;
                        const swell = Math.sin(Math.PI * Math.min(1, p * 1.25));
                        noiseInto(gainEnv(at, 0.002, 0.06 + 0.3 * swell * Math.random(), 0.05), at, 0.07, 'bandpass', 900 + Math.random() * 1800, 0.9);
                    }
                    const bed = gainEnv(t, 0.5, 0.1, dur);
                    noiseInto(bed, t, dur + 0.5, 'bandpass', 1500, 0.4);
                },
                fire(t, o) {
                    // the hottest-takes page: it catches with a soft whoomp, crackles for a few seconds, then dies down
                    // by itself. Leaving the page sooner fades it out too (never a hard stop). Returns that fade as its stop.
                    const hold = o.hold || 4.5, fade = o.fade || 3;
                    const { f } = noiseInto(gainEnv(t, 0.22, 0.3, 0.55), t, 0.8, 'lowpass', 160, 0.7);
                    f.frequency.exponentialRampToValueAtTime(1100, t + 0.3);
                    const s = ctx.createBufferSource();
                    s.buffer = fireBuffer();
                    s.loop = true;
                    const g = ctx.createGain();
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.exponentialRampToValueAtTime(1, t + 0.9);
                    g.gain.setValueAtTime(1, t + hold);
                    g.gain.setTargetAtTime(0, t + hold, fade / 4.5);
                    s.connect(g).connect(into);
                    s.start(t, Math.random() * 5);
                    s.stop(t + hold + fade + 0.1);
                    const stop = () => {
                        const now = ctx.currentTime;
                        g.gain.cancelScheduledValues(now);
                        g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), now);
                        g.gain.setTargetAtTime(0, now, 0.25);
                        try { s.stop(now + 1.4); } catch (_) {}
                    };
                    stop.len = hold + fade;
                    return stop;
                },
                rewind(t, o) {
                    // a flashback: a reversed swell that rushes backwards (bright to dark, getting louder),
                    // then lands with a soft tape stop as the tracking lines finish
                    const dur = o.dur || 1.6;
                    const g = ctx.createGain();
                    g.connect(into);
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(0.012, t + 0.15);
                    g.gain.exponentialRampToValueAtTime(0.3, t + dur - 0.06);
                    g.gain.linearRampToValueAtTime(0.0001, t + dur);
                    const hi = noiseInto(g, t, dur, 'bandpass', 6500, 1.1);
                    hi.f.frequency.exponentialRampToValueAtTime(1300, t + dur);
                    const body = ctx.createGain();
                    body.gain.value = 0.6;
                    body.connect(g);
                    const lo = noiseInto(body, t, dur, 'lowpass', 2600, 0.7);
                    lo.f.frequency.exponentialRampToValueAtTime(380, t + dur);
                    tone(gainEnv(t + dur, 0.003, 0.26, 0.2), 'sine', 115, 48, t + dur, 0.22);
                    noiseInto(gainEnv(t + dur, 0.001, 0.08, 0.03), t + dur, 0.04, 'bandpass', 1500, 1);
                },
                tvOn(t) {
                    // an old TV powering on: the switch thunks, static, the tube's whine, then the picture snaps open (+0.42 s)
                    tone(gainEnv(t, 0.002, 0.35, 0.09), 'sine', 110, 50, t, 0.1);
                    noiseInto(gainEnv(t, 0.003, 0.12, 0.18), t, 0.22, 'bandpass', 4000, 0.6);
                    tone(gainEnv(t + 0.05, 0.08, 0.02, 1.3), 'sine', 7800, 0, t + 0.05, 1.4);
                    const { f } = noiseInto(gainEnv(t + 0.42, 0.004, 0.3, 0.3), t + 0.42, 0.35, 'bandpass', 6000, 0.8);
                    f.frequency.exponentialRampToValueAtTime(500, t + 0.72);
                },
                clock(t, o) {
                    // the hands racing round: ticks that follow their speed (slow, fast, slow), then one heavier tock as they settle
                    const dur = o.dur || 2.2, n = o.n || 24;
                    for (let k = 1; k < n; k++) {
                        const p = k / n, x = p < 0.5 ? Math.sqrt(p / 2) : 1 - Math.sqrt((1 - p) / 2), at = t + dur * x; // when the ease reaches p
                        tone(gainEnv(at, 0.001, k % 2 ? 0.09 : 0.065, 0.03), 'square', k % 2 ? 2600 : 2000, 0, at, 0.035);
                    }
                    tone(gainEnv(t + dur, 0.002, 0.25, 0.12), 'triangle', 900, 500, t + dur, 0.14);
                    noiseInto(gainEnv(t + dur, 0.001, 0.12, 0.04), t + dur, 0.05, 'bandpass', 3000, 1);
                },
                mega(t) {
                    // a director's bullhorn keying up: a click, then a short tinny squawk
                    noiseInto(gainEnv(t, 0.001, 0.2, 0.03), t, 0.04, 'bandpass', 2200, 1);
                    const horn = ctx.createBiquadFilter();
                    horn.type = 'bandpass'; horn.frequency.value = 1400; horn.Q.value = 2.2;
                    horn.connect(into);
                    [[0.06, 0.14, 700, 1050], [0.24, 0.2, 1050, 760]].forEach(([d, len, f0, f1]) => tone(gainEnv(t + d, 0.01, 0.2, len, horn), 'square', f0, f1, t + d, len));
                },
            };
            const lastAt = {};
            let burst = [];
            // play one effect now; returns { stop() } so a page can cut it off when it goes
            function sfx(name, o = {}) {
                const fn = SFX[name];
                if (!fn || ctx.state !== 'running') return null;
                const t = ctx.currentTime + 0.01;
                // a fast tap can jump a page to its end and fire all its moments at once: keep that quiet
                burst = burst.filter((x) => t - x < 0.08);
                if (burst.length >= 2 || (lastAt[name] && t - lastAt[name] < (o.gap || 0.05))) return null;
                burst.push(t);
                lastAt[name] = t;
                const voice = ctx.createGain();
                voice.connect(fxBus);
                into = voice;
                let end = null; // a looping effect (the fire) hands back its own stop
                try { end = fn(t, o); } catch (_) { /* a failed effect is just silent */ } finally { into = fxBus; }
                const own = typeof end === 'function'; // the effect fades itself out (the fire)
                const life = (own && end.len) || o.dur || 0;
                setTimeout(() => { try { voice.disconnect(); } catch (_) {} }, (life + 3) * 1000);
                return {
                    stop() {
                        if (own) { end(); setTimeout(() => { try { voice.disconnect(); } catch (_) {} }, 1600); return; }
                        const at = ctx.currentTime;
                        voice.gain.cancelScheduledValues(at);
                        voice.gain.setValueAtTime(voice.gain.value, at);
                        voice.gain.linearRampToValueAtTime(0.0001, at + 0.12);
                    },
                };
            }

            wrappedAudio = {
                ctx, unlock, loadMusic, startMusic, stopMusic, duck, beatDelay, sfx,
                isMuted: () => muted,
                setMuted,
                suspend: () => { if (ctx.state === 'running') ctx.suspend().catch(() => {}); },
                resume: () => { if (wrappedIsOpen && ctx.state !== 'running') ctx.resume().catch(() => {}); },
            };
            loadMusic();
            unlock();
            return wrappedAudio;
        }

        // the app going to the background pauses Wrapped's sound; coming back resumes it
        document.addEventListener('visibilitychange', () => {
            if (!wrappedAudio) return;
            if (document.hidden) wrappedAudio.suspend(); else wrappedAudio.resume();
        });

        // ---------- opening + closing ----------
        let wrappedIsOpen = false;
        let wrappedInstance = null;
        let wrappedFontsRequested = false;
        const WRAPPED_FONTS_URL = 'https://fonts.googleapis.com/css2?family=Anton&family=Archivo:wdth,wght@62..125,100..900&family=Permanent+Marker&family=Special+Elite&display=swap';

        // The story's four fonts load only the first time Wrapped opens, so the app doesn't start any slower.
        function wrappedEnsureFonts() {
            if (wrappedFontsRequested) return;
            wrappedFontsRequested = true;
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = WRAPPED_FONTS_URL;
            document.head.appendChild(link);
        }

        function wrappedMessage(ov, text) {
            ov.innerHTML = `<div class="wr-wait"><span>${escapeHtml(text)}</span><button type="button" onclick="closeWrapped()">Close</button></div>`;
        }

        async function openWrapped() {
            if (wrappedIsOpen) return;
            if (!wrappedSignedInUserId()) {
                if (typeof openAuthModal === 'function') openAuthModal();
                return;
            }
            try { if (typeof closeMoreSheet === 'function') closeMoreSheet(); } catch (_) {}
            try { if (typeof closeNavMore === 'function') closeNavMore(); } catch (_) {}
            wrappedIsOpen = true;
            wrappedEnsureFonts();
            // sound must be started inside this tap (phones block audio until the user taps)
            const audio = wrappedAudioSession();

            const ov = document.createElement('div');
            ov.className = 'wrapped-overlay';
            ov.id = 'wrapped-overlay';
            ov.setAttribute('role', 'dialog');
            ov.setAttribute('aria-modal', 'true');
            ov.setAttribute('aria-label', 'Your Wrapped');
            ov.innerHTML = '<div class="wr-wait"><div class="wr-wait-reel"></div><span>Rolling the film…</span></div>';
            document.body.appendChild(ov);
            document.body.classList.add('wrapped-open');
            // OS back / the swipe-back gesture close it, like any other in-page step
            try { pushBackState('wrapped', () => closeWrapped({ fromBack: true })); } catch (_) {}

            let res;
            try {
                res = await fetchWrappedData();
            } catch (err) {
                try { emitLog('error', `Wrapped failed to load: ${String(err?.message || err)}`); } catch (_) {}
                res = { ok: false, reason: 'error' };
            }
            if (!wrappedIsOpen || !document.body.contains(ov)) return; // closed while it was loading
            if (!res.ok) {
                const left = WRAPPED_MIN_RATINGS - (Number(res.rated) || 0);
                wrappedMessage(ov, res.reason === 'too_few'
                    ? `Rate ${left} more movie${left === 1 ? '' : 's'} you watched this year to unlock your Wrapped.`
                    : res.reason === 'not_available'
                        ? "Wrapped isn't out yet. Check back soon!"
                        : 'Something went wrong loading your Wrapped. Try again in a moment.');
                return;
            }
            ov.innerHTML = wrappedStageMarkup(res.data.year);
            try {
                wrappedInstance = wrappedPlayer(res.data, ov, {
                    close: () => closeWrapped(),
                    addPicks: wrappedAddPicksToBucket,
                    audio,
                });
                if (audio) audio.startMusic();
            } catch (err) {
                try { emitLog('error', `Wrapped player failed: ${String(err?.message || err)}`); } catch (_) {}
                wrappedMessage(ov, 'Something went wrong loading your Wrapped. Try again in a moment.');
            }
        }

        function closeWrapped(opts = {}) {
            if (!wrappedIsOpen) return;
            // Closed with the X (not Back): unwind the history step openWrapped pushed, so a
            // later Back goes where the user expects. goBack runs that step's restore, which
            // calls back in here with fromBack. The timer is a safety net in case it doesn't.
            if (!opts.fromBack) {
                try {
                    const top = router.navStack[router.navStack.length - 1];
                    if (top && top.subState && top.label === 'wrapped') {
                        router.goBack();
                        setTimeout(() => { if (wrappedIsOpen) closeWrapped({ fromBack: true, dropStep: true }); }, 500);
                        return;
                    }
                } catch (_) {}
            }
            wrappedIsOpen = false;
            try { if (wrappedAudio) wrappedAudio.stopMusic(); } catch (_) {}
            try { if (wrappedInstance) wrappedInstance.destroy(); } catch (_) {}
            wrappedInstance = null;
            const ov = document.getElementById('wrapped-overlay');
            if (ov) ov.remove();
            document.body.classList.remove('wrapped-open');
            if (!opts.fromBack || opts.dropStep) { try { dropBackState('wrapped'); } catch (_) {} }
        }

        // The watchlist page's "Add these to your Bucket List" button. Same path as a right
        // swipe on Discover (the movie is synced into the catalog first, keywords and all).
        async function wrappedAddPicksToBucket(picks) {
            const list = (Array.isArray(picks) ? picks : []).filter((p) => p && p.tmdb_id);
            for (const p of list) {
                try { await addCardToBucketList({ title: p.title, year: p.year, tmdb_id: p.tmdb_id }); } catch (_) {}
            }
            invalidateWrappedCache();
            try { invalidatePageSnapshots('lists'); } catch (_) {}
        }

        // ---------- how people find it: the Home card + the More menu ----------
        // While Wrapped is visible to this user (live, or they're a tester), the Home hero's
        // "Your Movie Diary / CinemaTracker" title card BECOMES the Wrapped card: same spot, size
        // and style. Its accents use the exact COMPLEMENT of the user's theme color (hue turned
        // 180°), so it stands out against whatever theme they picked. Under 15 ratings the same
        // card shows a progress bar toward 15 instead of the Watch button.
        let wrappedHomeCardOriginal = null; // the card's normal content, put back if Wrapped turns off

        // an rgb triple for any CSS color (the theme helper first, else let the browser resolve it)
        function wrappedRgbOf(color) {
            const raw = String(color || '').trim();
            if (!raw) return null;
            try {
                const c = typeof parseColorToRgb === 'function' ? parseColorToRgb(raw) : null;
                if (c && [c.r, c.g, c.b].every(Number.isFinite)) return [c.r, c.g, c.b];
            } catch (_) {}
            const probe = document.createElement('span');
            probe.style.color = raw;
            probe.style.display = 'none';
            document.body.appendChild(probe);
            const m = getComputedStyle(probe).color.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
            probe.remove();
            return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
        }
        function wrappedHslToRgb(h, s, l) {
            const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
            const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
            return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
        }
        // The complementary color: same color turned 180° around the color wheel. Lightness is kept
        // in a readable band on the dark card; a gray theme (no hue to flip) falls back to gold.
        function wrappedComplementOf(color) {
            const rgb = wrappedRgbOf(color);
            if (!rgb) return null;
            const [r, g, b] = rgb.map((v) => v / 255);
            const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
            const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
            let h = 0;
            if (d > 0) h = max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
            if (s < 0.12) return { h: 42, s: 0.92, l: 0.6 };
            return { h: (h + 180 + 360) % 360, s: Math.max(0.45, s), l: Math.min(0.72, Math.max(0.52, l)) };
        }
        const wrappedHslCss = (c) => `hsl(${Math.round(c.h)} ${Math.round(c.s * 100)}% ${Math.round(c.l * 100)}%)`;

        function wrappedRetintHomeCard() {
            const card = document.getElementById('home-hero-title-card');
            if (!card || !card.classList.contains('is-wrapped')) return;
            const root = getComputedStyle(document.documentElement);
            const brand = root.getPropertyValue('--brand').trim();
            const second = root.getPropertyValue('--accent-2').trim() || root.getPropertyValue('--brand-2').trim() || brand;
            const c1 = wrappedComplementOf(brand) || { h: 42, s: 0.92, l: 0.6 };
            const c2 = wrappedComplementOf(second) || c1;
            card.style.setProperty('--wr-c', wrappedHslCss(c1));
            card.style.setProperty('--wr-c2', wrappedHslCss(c2));
            // dark or light text on the Watch button, whichever reads better on that color
            const [R, G, B] = wrappedHslToRgb(c1.h, c1.s, c1.l).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
            card.style.setProperty('--wr-on', 0.2126 * R + 0.7152 * G + 0.0722 * B > 0.32 ? '#0c0a10' : '#ffffff');
        }

        async function loadHomeWrappedBanner() {
            const card = document.getElementById('home-hero-title-card');
            if (!card) return;
            const st = await fetchWrappedStatus({ force: true });
            if (!document.body.contains(card)) return;
            if (!st.visible) {
                if (card.classList.contains('is-wrapped') && wrappedHomeCardOriginal != null) card.innerHTML = wrappedHomeCardOriginal;
                card.classList.remove('is-wrapped', 'is-ready');
                card.onclick = null;
                return;
            }
            if (!card.classList.contains('is-wrapped')) wrappedHomeCardOriginal = card.innerHTML;
            const year = Number(st.year) || new Date().getFullYear();
            const need = Number(st.needed) || WRAPPED_MIN_RATINGS;
            const have = Math.min(Number(st.rated) || 0, need);
            const left = need - have;
            const film = (typeof icons !== 'undefined' && icons.film) || '';
            const head = `<span class="home-hero-eyebrow">${film} Your year in film</span>
                <h1 class="home-hero-title">${year}<br/><span class="home-hero-title-accent">Wrapped</span></h1>`;
            card.innerHTML = left <= 0
                ? `${head}<button type="button" class="wr-home-watch"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1 L9 5 L2 9 Z"/></svg>Watch it</button>`
                : `${head}<p class="home-hero-sub">Rate <span class="wr-home-left">${left} more movie${left === 1 ? '' : 's'}</span> you watched in ${year} to unlock it.</p>
                   <div class="wr-home-progress"><span class="wr-home-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${need}" aria-valuenow="${have}"><i style="width:${(have / need * 100).toFixed(1)}%"></i></span><b>${have}/${need}</b></div>`;
            card.classList.add('is-wrapped');
            card.classList.toggle('is-ready', left <= 0);
            card.onclick = left <= 0 ? () => openWrapped() : null;
            wrappedRetintHomeCard();
        }

        async function refreshWrappedEntryPoints() {
            const st = await fetchWrappedStatus();
            const show = !!st.visible;
            ['more-wrapped-btn', 'nav-more-wrapped'].forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.style.display = show ? '' : 'none';
            });
            if (document.body.dataset.page === 'home') loadHomeWrappedBanner();
        }

        // ---------- admin: who can see Wrapped, and which dates it covers ----------
        async function syncAdminWrappedUI() {
            const sel = document.getElementById('admin-wrapped-status');
            const from = document.getElementById('admin-wrapped-start');
            const to = document.getElementById('admin-wrapped-end');
            const msg = document.getElementById('admin-wrapped-msg');
            if (!sel || !supabaseClient) return;
            try {
                const { data, error } = await supabaseClient
                    .from('Settings').select('wrapped_status, wrapped_start, wrapped_end').limit(1).single();
                if (error) throw error;
                sel.value = data.wrapped_status || 'off';
                if (from) from.value = data.wrapped_start || '';
                if (to) to.value = data.wrapped_end || '';
                if (msg) msg.textContent = '';
            } catch (_) {
                if (msg) msg.textContent = 'Run wrapped.sql first to use these controls.';
            }
        }

        async function handleAdminWrappedSave() {
            const sel = document.getElementById('admin-wrapped-status');
            const from = document.getElementById('admin-wrapped-start');
            const to = document.getElementById('admin-wrapped-end');
            const msg = document.getElementById('admin-wrapped-msg');
            const status = String(sel?.value || 'off');
            const start = String(from?.value || ''), end = String(to?.value || '');
            if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) {
                if (msg) msg.textContent = 'Pick a start date on or before the end date.';
                return;
            }
            try {
                if (!supabaseClient || !cachedIsAuthed) return;
                const { data: row } = await supabaseClient.from('Settings').select('id').limit(1).single();
                if (!row?.id) throw new Error('No Settings row found.');
                const { error } = await supabaseClient
                    .from('Settings').update({ wrapped_status: status, wrapped_start: start, wrapped_end: end }).eq('id', row.id);
                if (error) throw error;
                invalidateWrappedCache();
                refreshWrappedEntryPoints();
                const who = status === 'live' ? 'Everyone can see it now.' : status === 'testers' ? 'Only tester accounts can see it.' : 'Nobody can see it.';
                if (msg) msg.textContent = `Saved. ${who}`;
            } catch (err) {
                if (msg) msg.textContent = `Error: ${String(err?.message || err)}`;
            }
        }
