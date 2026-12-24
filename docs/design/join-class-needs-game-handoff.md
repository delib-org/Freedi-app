# Class needs game — handoff to the build session

Date: 2026-12-21. Written at the end of the design session, for the session that builds the game.
Branch: `feat/class-needs-game` (up to date with `dev` as of this date; documents and design boards only, no app code yet).

## 1. What is being built

A new kind of game in the Class app (`apps/join-class`): "פיצוח הצרכים", kind name on screen "צרכים מהתלמידים". One lesson, about 37 minutes, nine steps, everything on automatic timers. Students state needs, the AI mixes them into 10, every student picks 3, each group writes one proposal, students compare proposals need by need. Plus the teacher's planning interface ("תכנון משחק" and "משחקים") and the fixes for slow entry.

Tal's reason: the previous game failed in a real class. He approved the design in an interactive simulation and five teacher boards.

**The existing game is not removed.** It stays as its own kind beside the new one (working name "חקירה והצבעה"). Its code as it stood before this work is kept on the branch `archive/class-game-before-needs-game-2026-12-21` (see section 7).

## 2. Read in this order

1. `docs/design/join-class-needs-game.md` — product brief. Decisions D1 to D29 are Tal's and are fixed. P1 to P9 are proposals; several are settled inside the D list.
2. `docs/architecture/join-class-needs-game-architecture.md` — data model, the four seams for the second game kind, the server clock, the two AI calls, scoring, and the phased build plan (section 8). Read its last section, "Owner decisions received", too.
3. `docs/ia/join-class-needs-game.md` — playing the game: objects, labels, what each screen shows, what happens when a timer ends, latecomers, going back a step.
4. `docs/ia/join-class-game-planning.md` — the teacher's planning interface. **Start at the list at the top of its section 9**: it overrides the older tables above it.
5. `docs/performance/join-class-slow-entry-2026-12-21.md` — why students waited over a minute, and decisions S1 to S8, T1 to T3.
6. The boards, as the visual reference: https://claude.ai/artifact/5Uzb1ugXNjjhbBFWTvvtvK (private to Tal). Sources in `docs/design/class-needs-game/`: `Simulation.dc.html` (the whole game, teacher screen and phones) and `Teacher-1` to `Teacher-5` (teacher interface). These are mock-ups in one HTML file each, not app code.

Project rules are in `CLAUDE.md`. The app is **Mithril, not React**: there is no `useTranslation()`; it has its own `t()` and seven locale files per folder (he, en, ar, de, es, fa, nl).

## 3. Which document wins when they disagree

The documents were written in this order and later decisions were added on top. Precedence, highest first:

1. The brief's D list (D19 to D29 are the latest).
2. The "wording and structure changed" list at the top of section 9 of the planning IA spec.
3. The architecture plan, where it departs from the IA spec on purpose: raw needs, class needs and group proposals are **operational documents, not Statements**; the game's step and clock live in a server-written `classNeedsGames/{mainId}`; the QR stays `/m/{mainId}`.
4. The IA specs.
5. The simulation and boards, for look and wording only.

Known places where older text is outdated: "השער" (now "יעד הכיתה"), 40 words (now 45), "מוכנה / חסר: n" (now "מוכן לשחק / נשארו n צעדים"), "דוגמאות מוכנות" (now "משחקי WizCol"), five numbered editor parts (now four steps with a live phone preview), T4 (dropped).

## 4. The decisions most likely to be broken by accident

- Needs are the students' own. No prepared needs per scenario, no building blocks, no budget in this kind, no like/dislike voting.
- Nobody sees which side a named student chose: not the teacher, not tablemates, not the projected screen. Class totals only.
- Terms: a run is "משחק", preparing it is "תכנון משחק". A table is a group with a name ("קבוצה"); "שולחן N" is only the place.
- The teacher screen and the projected screen are one screen with a navigation bar; the bar shows the nine steps as circles, and a circle opens a popup with "עבור לשלב זה".
- The clock belongs to the server. Steps advance by themselves; the teacher can go back, forward, stop the clock and add a minute.
- Do not extend `LessonStepKeySchema` or put new step keys in `lessonPlan.steps`; deployed clients parse it strictly.
- The winner is decided by the students' comparisons (smoothed), never by the AI. "יעד הכיתה" is the AI coverage of the best final proposal.
- The second game kind ("תפקידים ותקציב") is **not** built now, but the four seams, the optional numbers on a need and the union body of a proposal must exist from the first build.
- The teacher look is the friendlier one in the boards (D27), and it is the direction for all Class teacher screens.
- Planning: one question per step with a live phone preview; in round steps the teacher sets "זמן דיבור לכל תלמיד" and the writing time separately; one "שמירה וסיום" button at the bottom of each step; what is missing is said in plain words with a button to the step.

## 5. Build order

Phases are in section 8 of the architecture plan. In short:

| Phase | What | Notes |
|---|---|---|
| 0 | Risk tests: AI mix, proposal check, entry timing on a real phone, drag on phones, 30 phones nudging the clock | No real student sentences exist (D24): write test sentences ourselves, and make both AI calls log inputs and outputs so quality is judged after each real game |
| 1 | Entry speed: S3 to S6, T1 to T3 | Independent lane; can start at once |
| 2 | Shared types and pure logic | Everything else depends on it |
| 3 | Server engine | |
| 4 | Client shell with placeholder steps | First demo on phones: a game that runs itself on the clock |
| 5 | Groups, latecomers, speaking rounds | |
| 6 | Needs: write, mix, review, pick three | |
| 7 | Group proposal | |
| 8 | Compare and results | |
| 9 | Planning interface | Parallel lane, needs only Phase 2. Build the four-step version, not the five-part form |
| 10 | Hardening and pilot | |

Suggested scope for the first build session: Phases 0, 1 and 2, then stop and show Tal the results of Phase 0 before any screen is built.

## 6. Open, needs Tal

- A Hebrew name for today's game kind ("חקירה והצבעה" proposed).
- Whether the teacher's note for a step shows on the projected screen (recommended: only in the popup).
- Default writing time for a need: 1:30 today; Tal said students "need time" to enter needs. 2:00 keeps the game at 38 minutes.
- "שמירה וסיום" returns to "תכנון משחק" (where a planned game is listed). Tal first said "home page"; not confirmed which page he meant.
- P2, P3, P5, P7, P8 in the brief; the small-class rules and the other owner decisions listed at the end of the architecture plan that D24 to D26 did not cover.
- Whether the friendlier look is applied to the existing teacher screens in the same work or later.

## 7. The old game

`archive/class-game-before-needs-game-2026-12-21` points at `dev` as it was on 2026-12-21 (commit fe548084e), before any code of the new game. To see or restore the old game: `git checkout archive/class-game-before-needs-game-2026-12-21`, or compare with `git diff archive/class-game-before-needs-game-2026-12-21 -- apps/join-class functions/src/classroom`. Do not delete or rewrite this branch.

## 8. How Tal works

- The main session orchestrates and hands tasks to sub-agents; it commits finished, verified work without asking; it deploys and pushes only when Tal asks.
- One shared working tree (`~/Documents/Freedi-app`): run `git status` first, never `git stash`, no new worktrees unless Tal asks (the `parallel-work` skill is the sanctioned way when he does).
- Functions deploy to `me-west1`, only the changed functions, with the deploy scripts.
- Replies to Tal in Hebrew, short and plain.
- `demo-scenario` skill starts a local Class and Studio with data; `ui-polish` holds his taste rules for screens.

## 9. What was not verified in the design session

- The boards and the simulation were checked by running their logic, and by the screenshots Tal sent. The design session never rendered them itself.
- Every cost and latency figure in the architecture plan is an estimate until Phase 0.
- The slow-entry causes are ranked by reading code; production was not measured.
- Not traced: whether the projector's QR uses `studentJoinUrl`; the condensation trigger and statement dispatcher gates; how the pen is freed on disconnect today.

## 10. Opening message for the new session

> We are building the Class needs game. Work on branch `feat/class-needs-game`. Read `docs/design/join-class-needs-game-handoff.md` first and follow its reading order. Then run Phase 0, Phase 1 and Phase 2 of the build plan, and stop to show me the Phase 0 results before building any screen.
