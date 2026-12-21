# Class: needs game ("פיצוח הצרכים") — product brief

Status: agreed with Tal in conversation, 2026-12-21. Not built.
App: `apps/join-class` (Class). A new game type next to the current lesson flow, not a replacement of it.
Simulation (interactive, Hebrew): https://claude.ai/artifact/5Uzb1ugXNjjhbBFWTvvtvK
Source of the simulation: `docs/design/class-needs-game/Simulation.dc.html`
IA spec (written against this brief): `docs/ia/join-class-needs-game.md`

## 1. Why

The previous classroom game failed in a real class. Tal's direction for the next one:

- A clear game loop that fits one lesson, 35 to 40 minutes, on automatic timers.
- Students state **needs** first, then groups compete to write the proposal that answers the class's needs best.
- Students never vote like/dislike. They judge which proposal answers a need best.
- Built on the current Class game: own phone per student, side choice, mixed tables, night look for students and the projected screen.

## 2. Decisions (all from Tal unless marked "proposed")

| # | Decision |
|---|---|
| D1 | Every student plays on their own phone. No shared phone. |
| D2 | The lesson opens with one or two videos that explain the challenge. The second is optional. |
| D3 | Each student places themselves between two sides on the existing Class side screen (five stops). |
| D4 | The system seats students at tables that mix opposing sides, as Class does today. Tables are three students in the simulation. |
| D5 | Every table is a group with a cool name (for example הדרקונים). The table number stays visible so students can find the seat. In the simulation the system gives the name. |
| D6 | Needs are the students' own. **No prepared needs per scenario.** Each student writes one need in free text. |
| D7 | The teacher triggers the mix: the AI turns everything written into **10 needs**, in one uniform wording (all start with a verb). The teacher can edit before continuing. |
| D8 | Each student picks their **3** most important needs and orders them, as in the Tables app today: a picked need rises to the top, the top three can be reordered, a fourth pick replaces the third. |
| D9 | Points: first place 2, second 1.5, third 1. A need's points are the sum over all students. Points set how much each need weighs. |
| D10 | Each group writes **one proposal in free text**, typed or dictated. No building blocks, no budget. |
| D11 | The AI reads the proposal and says which of the 10 needs it answers. The group can improve and check again before sending. |
| D12 | Comparison: each student, alone, gets three anonymous proposals (never their own group's) and **drags** a proposal under each need. The same proposal may go under several needs. There is no "none of them". A tap fallback is required (tap proposal, tap slot) because drag is unreliable on phones. |
| D13 | Everything runs on timers that students see, on the projected screen and on every phone. When time ends the game moves to the next step by itself. |
| D14 | In speaking rounds every student gets a personal timer (a full minute, nobody interrupts). |
| D15 | The teacher can still move the class back and forward at any moment, pause the clock and add a minute. |
| D16 | The teacher screen and the projector are **one screen** with a navigation bar at the bottom, as today. |
| D17 | The navigation bar shows all steps as circles with the current one marked. Clicking a circle opens a popup with the step's description and a "עבור לשלב זה" button. |
| D18 | A small QR is always on the projected screen. A latecomer scans it, is asked which side they prefer and (once the board exists) which 3 needs they prefer, and is then added to a table. |

Added by Tal on 2026-12-21, after the IA spec listed its conflicts with Class today:

| # | Decision |
|---|---|
| D19 | Terminology: a run is a **"משחק"** and its preparation is **"תכנון משחק"**. Not "שיעור". The simulation's "קוד השיעור" and similar are to be renamed. |
| D20 | Side privacy: keep today's rule if possible. Nobody, teacher or tablemate, sees which side a named student chose; only class totals are shown. The per-seat side shapes in the simulation are not to be built. |
| D21 | The class target is called **"יעד הכיתה"** in this game, not "השער". |
| D22 | The existing "בלי מכשיר" path is ignored for now in this game kind. |
| D23 | A proposal may be up to **45 words** (replaces P1's 40). The existing 280-character limit must not cut it. |

Added by Tal later on 2026-12-21, after the architecture plan and the friendlier teacher boards:

| # | Decision |
|---|---|
| D24 | No real student sentences are available before the build ("נלמד תוך כדי תנועה"). Phase 0's AI tests run on sentences we write ourselves and are re-checked on the first real classes. The mix and the proposal check must therefore log enough (raw needs, the 10 needs, the mapping, check results) to judge quality after each real game. |
| D25 | "יעד הכיתה" measures the AI coverage of the best final proposal: the share of need points that the best proposal answers. Default 80%. |
| D26 | The winner's score from comparisons is smoothed (prior weight 2; a per-need champion needs at least 2 judgments), so a single tap cannot decide a game. |
| D27 | The friendlier teacher look in the boards (game covers, round gold primary button, four-step planning with a live phone preview, warm wording) is "in a good direction" and is the direction for the teacher screens. It applies to the Class teacher screens in general, not only to this game. |
| D28 | The side question stays its own field at the top of the sides step, separate from the question to solve (Tal's canvas comment, then "הכל טוב"). |
| D29 | Ready-made games are called **"משחקי WizCol"** (Claude's reading of Tal's "משחקי WizCol זה אחלה": the name of the ready-made games, which also says who writes them). |
| D30 | After Phase 0: the AI keeps joining the needs, although it missed the 90% target for small needs, **and the teacher checks the joins**: she sees the students' sentences under each need before the pick opens ("Keep AI with check"). The manual pick stays the fallback when the mix fails. |

Claude's proposals that follow from D30, **not confirmed by Tal**: (a) her screen is also the projector (D16), so the sentences carry no names and show only when she opens a need; (b) she can take a wrongly joined sentence out as its own need, up to 12 needs (today she can only reword; the 12 changes D7); (c) the review time, now 30 s and then the pick opens by itself, is probably too short to check 30 sentences: 60 s, with "+ דקה" and her press to open sooner.

Still open: a Hebrew name for today's game kind ("חקירה והצבעה" proposed); whether the teacher's step note shows on the projected screen (architecture recommends: only in the popup).

Proposed by Claude, shown in the simulation, not yet confirmed by Tal:

| # | Proposal |
|---|---|
| P1 | (Settled by D23: 45 words.) Proposal limit of 40 words. Without blocks and budget there is no constraint, and a group can write "we will do everything". |
| P2 | In comparison each student judges only by the three needs they picked (ten rows do not fit a phone). Cost: a need few picked is judged by few. |
| P3 | A latecomer who arrives before the needs board exists is asked only for a side. |
| P4 | A latecomer's three needs count in the class points. |
| P5 | A latecomer goes to the smallest table that lacks their side, instead of a random table. Tal first said "random". |
| P6 | Class goal: the best proposal reaches 80% of the class's need points. |
| P7 | "Unmet need penalty": every need a proposal leaves unanswered costs a fixed 10, on top of its points, so minority needs are not dropped cheaply. Tal asked for the idea, has not accepted it. |
| P8 | The talk question at the end is about the need that fewest proposals answered (from the AI check). |
| P9 | The step description in the teacher's popup should be written for the teacher (what happens, what to say), not the rationale text used in the simulation. |

## 3. The lesson: nine steps, 37.5 minutes

| # | Step | Seconds | Projected screen | Phone |
|---|---|---|---|---|
| 1 | Join | 120 | Lesson code, count of students in | Name, waiting |
| 2 | Opening video, one or two | 240 | Video player; teacher may show video 2 | "Look at the screen" |
| 3 | Side | 90 | Dilemma, the two sides, count who chose | Existing Class side screen |
| 4 | Tables | 120 | All tables with group names and the mix of sides | Group name, table number, members |
| 5 | Needs | 270 | Count of needs, sample chips | Speaking round 3 x 60 s with a personal timer, then 90 s to write one need |
| 6 | Mix to 10, pick 3 | 150 | The 10 needs with live points | Pick 3 and order |
| 7 | Group proposal | 660 | Best proposal in class as % of need points, class goal, per-need coverage | Ideas round 3 x 60 s, then one shared text for the group, AI check, send |
| 8 | Compare | 300 | Progress count | Drag proposals under own three needs |
| 9 | Results and talk | 300 | Winning group, champion per leading need, class goal, talk question | Group's place, the need the group won |

The step lengths are Claude's proposal. The video step should take its length from the videos, or the videos need a length cap.

## 4. Scoring

- Need points: D9.
- Proposal score during writing (step 7): share of need points the AI says the proposal answers. This is feedback only.
- Winner: decided by students in step 8. A proposal's score per need is the share of its appearances in which it was dragged under that need; needs weigh by their points.
- Per-need champions: best proposal per need.
- The AI never decides the winner. Students will argue with an AI verdict; they accept each other's choices.

## 5. AI calls

| Call | When | Input | Output | Must hold |
|---|---|---|---|---|
| Mix needs | Step 5 to 6, on the teacher's action or the timer | All raw needs (about 30) | Exactly 10 needs in uniform wording, and for each raw need the need it joined | One call over the whole list, not the live per-statement synthesis pipeline. Code checks: every raw need mapped once, count is 10. Answer within about 20 s. Hebrew. |
| Check proposal | Step 7, each time a group presses check | The proposal text, the 10 needs | For each need: answered or not | Fast (a few seconds), same answer for the same text, short reason per need is optional |
| Dictation | Step 7, optional | Audio | Text | Can be the phone's own dictation at first |

Reuse from the existing synthesis work: the cluster data shape (a merged item that keeps its sources) and the short-title rubric. Do not reuse the live trigger-per-statement path: it is tuned for streams of hundreds, Hebrew accuracy measured low, and the first cluster tends to swallow the rest.

Two rules to protect minority needs when mixing: a need raised by two or more students and different in substance stays separate even if small; when merging down to 10, merge the two most similar, not the two smallest.

Fallback if the mix fails or is late: not decided. Prepared needs were rejected (D6). Options: retry once, then let the teacher pick 10 from the raw list by hand.

## 6. What is reused from Class today

Lesson code and QR join, anonymous students, side screen, table assignment by opposing sides, the single teacher/projector screen with a navigation bar, night look (students and projected screen), step model with teacher back/forward, Tables' pick-three ordering interaction.

## 7. What is new

Opening video step, group names, needs writing, AI mix to 10, pick-three with points, shared group proposal text, AI proposal check, drag comparison, step timers with auto-advance, personal speaking timers, latecomer path, step popup in the navigation bar, results with champions.

## 8. Risks to test before building screens

1. **AI mix quality and time** on 30 real Hebrew needs from 13-year-olds, including joke needs. If it is not reliable in about 20 s, step 6 stalls the lesson.
2. **AI proposal check**: consistent and fast enough that groups trust it and use it more than once.
3. **Load time on weak phones and weak school networks** (students waited over a minute for the game after the first screen in the last class). A game on timers cannot afford this; see the load-time findings from the same date.
4. **Automatic timers with a late or disconnected phone**: the step clock must come from the server, not from each phone.
5. **Drag on phones**: needs a real-device test; keep the tap fallback.

## 9. Open questions

- P1 to P9 above.
- Who names the group: the system (as simulated) or the group.
- Table size when the class does not divide by three; minimum group size for a shared proposal.
- What a student who sent no need, or picked fewer than three, gets in steps 6 and 8.
- Whether the teacher sees the raw needs and who wrote them.
- Whether the status line in the navigation bar, now projected to the class, should show numbers only.

## 10. Game types: one engine, several kinds of game (added 2026-12-21)

Tal wants a second kind of game later, and the code must be built so it is possible without a rewrite. He also wants one teacher interface that plans both kinds.

**Kind A, "needs from the students"** is the game in sections 1 to 9.

**Kind B, "roles and a budget"** (Tal's example: cost of living). Each student gets a role with numbers: Ministry of Health needs 40 billion NIS, Ministry of Defence 100 billion, a household that pays taxes, and so on. Every amount is also shown per person (40 billion over about 10 million residents is about 4,000 NIS a person a year). Tables mix one of each role, so each table is a small government that must write one budget.
Claude's advice, which Tal accepted ("כן"): the role belongs to a student, not to a whole group, so the conflict stays inside the table. Kind B is **not** in the first build.

What differs between the kinds, and therefore must be a setting of the game and never hard-coded:

| Setting | Kind A | Kind B |
|---|---|---|
| What a table mixes by | The side each student chose | The role each student was given |
| Step 3 | Choose a side | Receive a role card with its numbers |
| Where needs come from | Each student writes one; the AI mixes them to 10 | Each role brings a prepared need with numbers; the student words why it matters |
| Form of the group proposal | Free text | A division of a fixed total among the needs (plus a sentence) |
| How a proposal is checked while writing | AI says which needs it answers | Arithmetic: does it fit the total, how much of each need is funded |
| Constraint | Word limit (proposed) | The total budget |

Everything else is shared: join, opening videos, tables as named groups, pick three and order, comparison by dragging, timers, teacher navigation, latecomers, results.

Requirements on the code so kind B can be added later:
- A game is a **plan**: an ordered list of steps, each with a type, a duration and settings. The nine steps of kind A are one plan, not the shape of the engine.
- "Mix key" (side or role), "needs source", "proposal form" and "proposal check" are values in the plan with one implementation each today and a clear place for the second.
- A class need has optional numbers (amount, unit, per-person amount) from the start, even though kind A leaves them empty.
- A group proposal has a body that is either text or a list of amounts per need.
- Nothing in scoring assumes free text: it works on "this proposal answers this need to this degree".

## 11. The teacher's planning interface (added 2026-12-21)

Tal: the teacher needs two clear places, **"תכנון משחק"** (planning a game) and **"משחקים"** (games), and it must be obvious how a game is planned. The same interface must plan kind A now and kind B later. Design boards are wanted.

To settle in the IA spec `docs/ia/join-class-game-planning.md`, consistently with the existing teacher home, lesson plans and lesson settings in Class:
- What "a plan" and "a game" are, and how they relate to the existing objects and names in Class (the existing teacher home already uses the words משחק and פעילות).
- What the teacher fills in for kind A: title, the dilemma text, the two sides, one or two videos, class, step durations (with a total that shows whether the lesson fits 35 to 40 minutes), table size, word limit, class goal.
- What changes for kind B: roles with amounts instead of sides, the total budget.
- Starting a game from a plan, and what the list of games shows (planned, running, finished, results).
