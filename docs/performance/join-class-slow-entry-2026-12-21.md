# Class: students waited over a minute to enter the game — findings and decisions

Date: 2026-12-21
Status: decisions recorded and T1 to T4 approved by Tal, nothing built. Found by reading the code; production was not measured.
Related: `docs/performance/join-class.md` (out of date, see the end), `docs/design/join-class-needs-game.md` (the next game runs on timers, so a slow entry costs a student whole steps).

## What Tal saw

In a real class some students saw the first screen and then waited more than a minute for the game. Weak phones on a weak school network.

## What happens between the first screen and the game

The same splash stays on screen the whole time (`src/views/Splash.ts` draws the same DOM as the HTML boot splash). Behind it the phone does about 8 to 10 network round trips, one after another, to 5 or 6 different servers:

1. Entry JavaScript and CSS (about 272 kB gzipped; the CSS blocks the first paint).
2. Wait for the language file before the routes mount (up to 8 s, then up to 3 s more).
3. reCAPTCHA script from Google, then an App Check token exchange (`src/lib/appCheck.ts`).
4. Anonymous sign-up (waits for the App Check token).
5. The `classResolveCode` cloud function (waits for the token; SDK timeout 70 s, started only after the token arrives).
6. Three Firestore reads in a row in `MainHub.startHub`: the lesson, its sub-questions, the admin check.
7. Listeners, the realtime-database chunk for the server clock, and the lazy chunk of the step screen.

## Causes, most likely first

| # | Cause | Confirmed in code | Guess |
|---|---|---|---|
| 1 | App Check (reCAPTCHA v3) sits in front of every request | Sign-up, the function call and Firestore all wait for the token. No timeout on reCAPTCHA start-up. The server does not enforce App Check yet. No early connection to Google's reCAPTCHA hosts | Tens of seconds on a weak phone; can stall when a school filter slows Google |
| 2 | `classResolveCode` | No `minInstances`, 512 MiB, large bundle. Runs three rate-limit transactions in a row, one on a document shared by everyone behind the school's IP address, and fails closed. 70 s client timeout | Cold start plus 30 phones contending on one document. A stuck call waits 70 s, then shows "offline": this matches "over a minute" |
| 3 | Background downloads compete for the network | At `load` the service worker precaches 100 files (about 867 kB gzipped, teacher screens included); the Google sign-in popup is warmed for students too; Sentry, the English language file and later steps are fetched | Tens of seconds on a shared 1 Mbps link |
| 4 | Sequential reads | The three reads in step 6 run one after another | 2 to 10 s |
| 5 | JavaScript size on a weak CPU | About 0.9 MB raw before the app's first paint (Firebase is 699 kB) | 3 to 10 s |
| 6 | Nothing tells the student what is happening | One unchanging splash, no progress, no slow-network message, no overall timeout in `ClassCode` or `MainHub` | Does not cause the wait; makes it feel endless and hides where it stalled |

Not a cause: fonts (small, self-hosted, `font-display: swap`).

Why the tests missed it: `perf:gate` checks only the size of the entry bundle. `perf:throttle` runs against local emulators, where App Check is off and the function is always warm, and it stops the clock when the code resolves, not when the game appears.

## Decisions

Decided by Claude. Safe, no change to security or cost; to be built first:

| # | Decision | Why |
|---|---|---|
| S1 | **Measure before tuning.** Record a timestamp at each stage of entry (script start, language ready, App Check token, signed in, code resolved, lesson read, first step screen) and send them to Sentry as one trace per student entry, with the connection type | Causes 1 to 3 are ranked by reasoning. Real numbers from one class decide which to fix hardest |
| S2 | **The measured goal is "first step screen", not "code resolved".** Change `perf:throttle` to stop there | The current test measures half the journey |
| S3 | **Students do not pay for teachers.** Register the service worker and start its precache only after the student is inside the game; remove teacher chunks from what a student phone precaches; do not warm the Google sign-in popup on student routes; load Sentry after entry (keep a small early error catcher) | Frees the network during the seconds that matter |
| S4 | **Read in parallel.** Lesson, sub-questions and admin check start together. The server-clock chunk and the first step chunk start as soon as the lesson id is known | Removes round trips from the chain |
| S5 | **Open connections early** to the function host, the App Check host, Google's reCAPTCHA hosts and the realtime database (`preconnect`) | Each new host costs a handshake on a slow network |
| S6 | **A loading screen that talks.** Stages in words ("מתחברים", "נכנסים לשיעור", "מכינים את המשחק"); after 15 s "הרשת איטית, עוד רגע"; after 40 s a "נסו שוב" button. A timeout on the whole entry, so nobody waits 70 s to learn it failed | Students and the teacher can see it is working and where it is stuck |
| S7 | **Test on a real cheap Android phone against production**, on a throttled connection, before the next class. Write the result in `docs/performance/join-class.md` | The existing doc asks for this test and holds no result |
| S8 | **A late student joins the current step.** The new game's step clock comes from the server, and a phone that enters late is placed in the running step with the time that is left | On timers, a slow phone must not shift the whole lesson |

Approved by Tal on 2026-12-21 (he answered "1. מקובל 2. כן 3. כן 4. כן" to these four; they change security or cost). Not built yet:

| # | Recommendation | What it costs |
|---|---|---|
| T1 | **Do not make student entry wait for App Check** while the server does not enforce it; at the least give it a short timeout (about 3 s) and continue without a token | When enforcement is turned on later, students without a token would be refused, so enforcement and this change must be planned together |
| T2 | **Keep `classResolveCode` warm** (`minInstances: 1`) | A small monthly cost for one idle instance |
| T3 | **Take the per-IP rate limit off `classResolveCode`**, or count per lesson code instead | A whole class shares one IP address, so this limit hits exactly the classroom. Abuse protection on this function becomes weaker; the per-user and global limits stay |
| T4 | **Resolve the lesson code without a cloud function** (one direct read of a public code document), if security review allows | Fastest option, removes the cold start entirely. It was a direct read once and was moved to a function; the reason needs checking before going back |

**T4 checked the same day and dropped.** The comments in `functions/src/classroom/fn_classResolveCode.ts` say the lookup was moved into a function on purpose (security audit S9, pen test M-3), so the direct read does not come back. The QR already skips the function: `studentJoinUrl` returns `/m/{mainId}`. Keep it that way; only students who type the six digits pay for the function. Not traced: whether the projector's QR uses the same helper.

## Order of work

S1 and S2 first (small, and they tell us the truth). Then S3 to S6 together. T1 to T4 are approved and follow; T4 starts with a check of why the code lookup was moved into a function. S7 closes the work. S8 belongs to the new game's build.

## The old doc

`docs/performance/join-class.md` says entry is one `getDoc` (it is now a function call), lists a budget of 341,100 bytes (it is 276,200) and reports a 2.95 s median measured on emulators. It was rewritten on 2026-12-21 with the entry-speed work (before/after table, current budget, the S7 steps); the S7 phone test itself is still to do.
