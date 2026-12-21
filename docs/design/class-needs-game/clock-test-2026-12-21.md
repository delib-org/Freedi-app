# Phase 0e: the game clock with thirty phones

Date: 2026-12-21. Code: `functions/src/classroom/needs/engine/advance.ts`. Script: `functions/scripts/needsGame/clockContention.ts`.

**Go.** Each part end moved the class exactly once, and every phone saw every step once, in order.

30 separate Firestore clients, 6 server clients, 12 part ends per case, local Firestore emulator. The times include 160 ms added for two network trips.

| Case | Moves (of 12) | Calls per part end | Errors | Seen on phones after the end, p50 / p95 / max |
|---|---|---|---|---|
| Teacher screen awake | 12 | 1 | 0 | 186 / 211 / 211 ms |
| Teacher screen asleep | 12 | 2.7 | 0 | 802 / 821 / 827 ms |
| All thirty at the same moment | 12 | 30 | 0 | 195 / 216 / 216 ms |

Threshold in the plan: p95 under 1,500 ms.

## What the test changed

The plan (architecture 3.2) used a Firestore transaction. On the emulator that failed: with the teacher screen asleep only 2 of 12 moves happened and 29 calls ended in errors; with thirty at once phones saw the move after 3.9 s (p50) and 7.3 s (p95). The emulator is harsher about transaction locks than production, but the class clock should not rest on that difference.

`advanceIfDue` now reads the game doc and writes it only if it has not changed since (`lastUpdateTime`). One nudge wins; the others are refused at once and read that the class already moved. If only another field changed in between, it looks again (up to 5 times).

## Not proven here

- Production latency: the callable, its cold start and a school network are not in these numbers. Measure in the first rehearsal.
- The phone's own timer, and a phone retrying after a failed call (Phase 4 must include that retry).
- The one-minute sweep (Phase 3).

## Run it again (about a minute)

Write `open.rules` (allow everything) and a `firebase.json` with only a Firestore emulator on a free port into an empty folder outside the repo, then from that folder:

```bash
firebase emulators:exec --only firestore --project demo-needs-clock --config firebase.json "cd <repo>/functions && npx tsx scripts/needsGame/clockContention.ts"
```
