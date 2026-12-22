# WizCol Class (apps/join-class): student entry performance

Budget source: IA `docs/ia/agora-classroom.md` section 9b (first screen <= 300 kB gzipped, one Hebrew font, no autoplay,
tested on slow 4G + 4x CPU and on one real low-end Android). Cause analysis and decisions:
`docs/performance/join-class-slow-entry-2026-12-21.md`. Last updated 2026-12-21 on branch `feat/class-entry-speed`.

## What entry is today

A student reaches the game three ways: typing the six-digit code (`/c/:code`), a link or QR (`/m/:mainId`), or a seat link
(`/seat/...`). The chain, and what each hop is:

1. HTML, the boot splash (inline, paints before any JavaScript), then the entry module, Firebase and the Hebrew language file.
2. Anonymous sign-in (`ensureUser`).
3. Only for a typed code: **`classResolveCode`, a cloud function call** (not a document read: it moved into a function on
   purpose, audit S9 and pen test M-3). A link or QR skips it.
4. The lesson, its sub-questions and the admin check are read **together**; the server-clock chunk and the first step chunk
   start loading as soon as the lesson id is known.
5. The first step screen is drawn. That moment (`<html data-entry="ready">`) is what is measured, not "the code resolved".

App Check (reCAPTCHA v3) sits in front of every request on the production hosts. A student's entry does not wait for it (see "Slow 3G" below); elsewhere a request waits **at most 3 s**
(`lib/appCheckCap.ts`) and then goes on without one. The servers do not enforce App Check yet; when they do, this cap and the
enforcement must be planned together (a student whose token timed out would be refused).

## What a student sees while waiting

One splash, the same element from the first paint to the game (no jump, no restarted animation). It says, in the language of
the page: "מתחברים", then "נכנסים למשחק", then "מכינים את המשחק". After 15 s: "הרשת איטית, עוד רגע". After 40 s a "נסו שוב"
button that really restarts the entry. After 55 s the entry gives up (a typed code returns to the code screen with the offline
message and the code kept; a link shows the "unavailable" screen). Text comes from the app's own dictionaries in all seven
languages. Announced politely to screen readers (`aria-live="polite"`).

## Measuring

Every student entry sends one message to Sentry, `class entry ok` or `class entry error|timeout|abandoned` (the SDK is loaded
after entry; a report that is ready first waits for it), with the tags `entry.kind` (`code`, `typedCode`, `link`),
`entry.outcome`, `entry.stuckAt` (the stage it was stuck at, or `none`), `entry.appCheck` (`off`, `token`, `timeout`,
`failed`) and `entry.connection` (the connection type). It holds stage timestamps in milliseconds since
the page started, never a class code, a name or typed text. Stages: `scriptStart`, `languageReady`, `appCheck`, `signedIn`,
`codeResolved` (typed code only), `lessonRead`, `firstStepScreen`. The same trace is on the page as `data-entry-trace` for
tests. A later phase adds its own stage (the game document read) by adding one name to `ENTRY_STAGES` in `lib/entryTrace.ts`.
An entry the student abandons by closing the tab is not reported (Sentry is held until entry ends).

## Gate (CI)

`npm run build && npm run perf:gate` in `apps/join-class` (also a step of `.github/workflows/join-class.yml`).

| Check | Rule | Before | After |
|---|---|---|---|
| Student entry, gzip -9 | <= `BUDGET_GZIP_BYTES` = 276,200 B (measured + about 1 %); **target 300,000 B** | 273.7 kB | **275.2 kB** (1.0 kB under the budget; not loosened) |
| Font families in built CSS | 1 | 1 | 1 (`Assistant`) |
| `autoplay` anywhere in `src/` and `dist/` | none | none | none |

| File | gzip, after |
|---|---|
| `firebase-*.js` (auth + firestore + functions + database SDK) | 173.2 kB |
| `index-*.js` (app, router, Mithril, entry trace, loading screen, App Check cap) | 68.9 kB |
| `index-*.css` | 23.5 kB |
| `he-*.js` (default locale) | 9.6 kB |
| **Total** | **275.2 kB** |

The entry grew by 1.5 kB gz for the talking loading screen, the trace and the App Check cap. The earlier doc's 334 kB figure
and 341,100 B budget were stale: the entry had already been cut to about 274 kB before this work.

## Before and after (slow 4G, 4x CPU, cold cache)

`scripts/perf-throttle.mjs`: Google Chrome through Playwright (`--channel=chrome`), CDP slow 4G (1.6 Mbps down, 750 kbps up,
150 ms RTT) and CPU x4, service worker blocked, 390 x 800, dist served with gzip, the **first step screen** as the finish line.
The same seeded lesson, the same machine, both builds run back to back, 7 cold runs each, own Firebase emulators on localhost
(only the page is throttled). "Before" is commit `a829a2e84` (the measurement tool, no entry change); "after" is this branch.

| Metric (median of 7) | Before | After | Change |
|---|---|---|---|
| FCP / LCP (the boot splash) | 1088 ms | 1092 ms | none |
| **First step screen** | **3244 ms** | **3028 ms** | **-216 ms (-7 %)** |
| Transferred up to the first screen | 425 kB | 430 kB | +5 kB |

Per stage, median ms since the page started:

| Stage | Before | After |
|---|---|---|
| scriptStart | 1842 | 1861 |
| languageReady | 1869 | 1883 |
| signedIn | 2251 | 2267 |
| codeResolved | 2429 | 2451 |
| lessonRead | 3084 | 3001 |
| firstStepScreen | 3230 | 3011 |

How to read this, plainly: on emulators the gain is small. It comes from reading the lesson, its questions and the admin check
together (lesson read 83 ms sooner) and from the first step's code already being loaded when the lesson arrives (first screen
10 ms after the lesson, was 146 ms). Everything the work was really aimed at is **invisible here**: App Check is off on
localhost, the function is always warm, there is no school filter, no 1 Mbps link shared with a service-worker precache, and the
emulators are not 150 ms away. Those are the causes of a minute-long wait, and this measurement cannot show their fix. Do not
quote 3.0 s as what a student sees in a classroom.

What does change on a real phone, by construction (not measured):

- The service worker is registered only after the student is inside the game, and what it precaches is restricted to chunks a
  student can reach: 100 files / 2268 KiB raw became 58 files / 1648 KiB raw (25 teacher-only chunks and 9 stylesheets gone).
  A few small mixed chunks remain (about 15 kB gz). The Google sign-in popup is no longer warmed for students; Sentry loads
  after entry.
- Early connections (preconnect) to the functions host, the realtime database and, on production hosts, the App Check and
  reCAPTCHA hosts.
- A stuck App Check costs at most 3 s instead of unbounded.
- `classResolveCode` keeps one warm instance (no cold start for the first students) and no longer writes one per-address
  document that a whole class behind one school address shared.
- A hung call can no longer hold the screen for 70 s: slow line at 15 s, retry button at 40 s, give up at 55 s.

### The server-side counters under 30 phones

`classResolveCode` still writes, per call, the caller's own counter (a different document per phone) and one of 16 shards of the
global daily counter (chosen at random; the limit per shard is 6,250). Measured against the Firestore emulator with 40 distinct
anonymous users calling at once: one call alone 19 ms; bursts of 10 to 40 showed tails of 2 to 7 s. Setting the global counter
to 256 shards did not remove them, and neither did removing the global counter altogether, so the tail comes from the emulator
(a single worker process starting up and serving a burst), not from the shared counter. That is evidence, not proof about
production: production Firestore queues transactions on one document instead of retrying them, and 40 phones over 16 shards put
about two or three on each. No change was made to the global counter. If real entries still show a tail on `codeResolved`, look
there next.

## Slow 3G against production, 2026-12-22

35 phones at slow 3G (400 kbps, 400 ms) entered a real game on the live site in 13.7 s (median, `class.wizcol.com` redirect
included). All 35 waited the whole 3 s App Check cap and went in without a token. Branch `perf/class-fast-entry` then moved
everything a student does not need to get in to after the entry. Same machine, both builds served under the production host name
against the production backend, a lesson link that does not exist, 3 paired cold runs, time until the answer is on the screen:

| Median | Before | After |
|---|---|---|
| First paint (the splash) | 3.05 s | 0.95 s |
| Sign-in request sent | 9.0 s | 5.9 s |
| **Answer on the screen** | **11.8 s** | **8.8 s** |

- App Check is created 15 s after a student's entry ends, and no student request waits for it (`lib/appCheck.ts`). Teachers and
  the front door start it at once, as before. A student's entry trace now says `entry.appCheck: deferred`, so it no longer
  tells how many phones can get a token: measure that before enforcement is switched on.
- The stylesheet comes after the splash in the page, so the splash paints at once (`paintSplashFirst`).
- A student's link no longer preloads Assistant, which its screens do not draw in, nor opens connections it does not wait for.
- The server clock's SDK (35 kB) starts with the lesson's listeners, not beside the sign-in.

What is left at this speed is mostly the bundle: Firebase is 146 kB of brotli, about 3 s.

## Not yet measured: a real cheap Android phone against production (S7)

Nothing above was run on a phone or against production. Before the next class, Tal (or whoever has the phone):

1. Deploy first (see the end of this file for what), then use a cheap Android phone that has never opened the app (or clear the
   site data: Chrome, Settings, Site settings, wizcol Class, Clear and reset). Ideally on the school's own wifi.
2. On a laptop, open Chrome, `chrome://inspect`, connect the phone with USB debugging, inspect the page, Network tab, throttling
   "Slow 4G" (or run on the school wifi without throttling, once each).
3. Open the production Class address and type a real open lesson's six digits (and once more via its QR link). Stop at the first
   step screen. Do this 5 times, clearing site data between runs.
4. Write down for each run: seconds until the first step screen, and any of the slow line (15 s) or retry button (40 s) shown.
5. Read the entry traces in Sentry (organization `freedi`, the Class project): search for the message `class entry`. Group by the
   tags `entry.kind`, `entry.outcome`, `entry.stuckAt`, `entry.appCheck`. Look at `entry.appCheck:timeout` (how many students arrive without a token
   today: the number to know before server enforcement is switched on), and at the stage where `timeout` and `error` entries
   stop. In a real class, compare the median `firstStepScreen` to the table above.
6. Put the numbers into a table here, next to the emulator one.

## Reproduce

```
cd apps/join-class
npm run build && npm run perf:gate
# own emulators (never the default suite), seed a lesson, build for those ports, then:
VITE_EMULATOR_AUTH_PORT=9135 VITE_EMULATOR_FIRESTORE_PORT=8135 VITE_EMULATOR_DATABASE_PORT=9035 \
  VITE_EMULATOR_FUNCTIONS_PORT=5035 npx vite build --outDir /tmp/join-class-perf
node scripts/perf-throttle.mjs --dist=/tmp/join-class-perf --code=<classCode> --runs=7 [--channel=chrome]
```

The header of `scripts/perf-throttle.mjs` has the seeding command.

## To deploy

Join-class hosting, and one function: `classResolveCode` (the `minInstances` and the budget change). No other function changed.
