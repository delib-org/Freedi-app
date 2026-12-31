# Class: Needs game ("פיצוח הצרכים") — IA spec

Status: draft
Date: 2026-12-21
Supersedes: nothing. A second game type next to the current Class game; the current game is unchanged.
Brief: `docs/design/join-class-needs-game.md` (D1–D18 fixed, P1–P9 open). Mock: `docs/design/class-needs-game/Simulation.dc.html`.
Builds on: `join-class-teacher-console.md`, `join-class-proposals-flow.md`, `join-class-tables-merge.md`, `join-class-lesson-plan.md`, `join-class-teacher-home.md` (glossary), `join-class-no-device.md`, `tables-class-bridge.md`.
Read in code: `apps/join-class/src/lib/{lesson,lessonCore,lessonStepMove,studentStage,surface}.ts`, `lib/classroom/{serverClock,arrival,introVideos}.ts`, `views/student/prefetchSteps.ts`, `views/teacher/projector/ProjectorControls.ts`, `index.ts` (routes), `lib/locales/*`, `packages/shared-types/src/models/classroom/*`, `StatementSettings.ts`, `TypeEnums.ts`, `apps/tables/src/logic/ranking.ts`. Conflicts found are numbered C1–C19 in §9.

Words used here: the screen word for one run with a class is **משחק** (glossary, 2026-12-17); the code word is `lesson`. This spec says "game" for the run and `lesson` only for code.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Student (12–15, Hebrew, own phone, anonymous, name only) | Always know what to do now and how much time is left; say a need, pick three, write one proposal with the group, compare | Another student's side, raw need with its author, three needs, or comparison choices; which group wrote a proposal, until Results; teacher controls; the AI check of another group |
| Latecomer (same student, arrives after step 3) | Get into a group in under a minute and land on the class's current step | The same; also never a dead "wait for the teacher" screen |
| Teacher (not technical; her screen IS the projected screen) | Let the clock run the game; step in only to go back, go forward, stop the clock, add a minute | Which side a student chose (existing rule, kept); who chose which needs; who placed which proposal; a refused text on the shared screen |
| The class looking at the projected screen | See the step, the time left, the class's numbers, the QR | Everything the teacher must not see, plus: any student name next to a side, a need or a choice; group names next to proposals before Results |

Rule that follows from "one screen" (D16): everything on `/t/:mid` is public to the room. Anything private to the teacher lives behind one door, "מה כתבו" (§5).

## 2. Object model
| Object | Meaning | Cardinality | Lifecycle |
|---|---|---|---|
| Game (code `lesson`) of kind needs | One run with one class | 1 class, 9 steps, 1 clock | live / paused / open / ended (unchanged) |
| Step | One of nine fixed stages, each with a length in seconds | 9 per game, one current | waiting → opening → side → tables → needs → needsPick → groupProposal → compare → results |
| Step part | A stretch inside a step; has no label "שלב" | needs: round, write. needsPick: mixing, review, pick. groupProposal: round, write | moves by the clock, never by a student |
| Step clock | Server-owned end moment of the current step | 1 per game | idle (step 1, before the start) → running → stopped → running → ended (auto-advance) |
| Side | Where a student stands between two sides | 0..1 per student | open at step 3 and in the late path; locked once the student is in a group |
| Group = table | The students who play together; has a **name** and a **table number** | 1 per student; about 3 students (seats setting); 1 proposal | none → seated → has draft → sent |
| Raw need | The one sentence a student writes | 0..1 per student | draft (phone only) → sent → refused (language) → mixed into one class need |
| Class need | One of the class's 10 needs, uniform wording; keeps its source raw needs | 10 per game (after a failed mix: what the teacher picked); 1..n raw needs each | proposed (mix) → edited by teacher → open (pick) → frozen (from step 7) |
| Need choice | A student's ordered three class needs: 2 / 1.5 / 1 points | 0..1 per student, 0..3 needs | empty → partial → confirmed; reopens only if the teacher goes back to step 6 |
| Need points | Sum of all choices for one class need | 1 number per class need | live at step 6, final at step 7 |
| Group proposal | One shared text per group | 0..1 per group; n versions | draft → checked → sent → sent again (new version) → final at step 8 |
| Proposal check | The AI's answer for one version: per class need, answered or not | 0..n per proposal; newest counts | fresh → stale (text changed) |
| Comparison | One student's set: three proposals, none their group's, and a placement per need | 0..1 per student; placement: need → one proposal | dealt → partial → done |
| Results | Winner, order of proposals, champion per need, the goal, the talk question | 1 per game | absent → computed on entering step 9 → recomputed on re-entry |
| Latecomer | A student whose first join is at step 4 or later | state of a student, not a record | answering → seated |

**Mapping onto the Statement tree and existing collections.** Checked against `StatementType`, `StatementSchema`, `ClassTableSchema`, `ClassTableMarkerSchema`, `classSides`.
```
home (group)                                      existing
  game = lesson (question, statementSettings.lessonPlan, classLesson)      existing; NEW statementSettings.classGameKind = 'needs' (plain string)
    challenge question (question, classRole 'challenge')                   existing: "השאלה לפתרון"
      group proposal (option, classTable { tableId, shared: true, coAuthors })   existing shape, one per group
    needs question (question, parentId = game)                             NEW use; marked by a NEW plain-string setting, not ClassRole
      raw need (option, deliberativeElement 'needs', creatorId = student)  NEW use
      class need (option, isCluster true, integratedOptions = raw need ids)  NEW use
```
| Object | Stored as | New in shared types |
|---|---|---|
| Game kind | `statementSettings.classGameKind` on the game; same field on `ClassGameSettingsSchema` so a prepared activity carries it. Absent = today's game | yes, optional string (picklist = strict-parse trap) |
| Step, step part, clock, class-need summary, counts, mix status, results | NEW doc `classNeedsGames/{mainId}`, server-written, readable by the game's members. One small doc a phone needs to paint any screen | yes: `ClassNeedsGame`, `NeedsStepKey` (string union, not a valibot picklist inside `LessonPlan`) |
| Group name | NEW optional `ClassTable.name` | yes |
| Speaking round | Existing `ClassTable.speakerUid`, `speakerEndsAt`, `speakerMs`, `spokenUids`; order set by the server | no |
| Shared draft, pen | Existing `ClassTable.writerUid` (pen). NEW optional `ClassTable.draft` (text that survives a pen change and a reload; `liveDrafts` in RTDB is cleared on disconnect, so it cannot hold it) | yes |
| Side | Existing `classSides/{uid}--{mainId}` (owner-only) + `sidePickedAt` | no |
| Need choice | NEW `classNeedChoices/{mainId}--{uid}`: `ranked` (≤3 ids), `confirmedAt`; owner-only like `classSides`. Not an `evaluation`: the value is a rank, not −1..1, and evaluation writes fire consensus triggers | yes |
| Proposal check | NEW `classProposalChecks/{id}`: proposal id, version, per-need answered, optional reason; server-written; group members and the server read it | yes |
| Comparison | NEW `classComparisons/{mainId}--{uid}`: `dealt` (≤3 proposal ids), `placements` (need id → proposal id), `doneAt`; owner-only | yes |
| Latecomer | NEW optional `joinedStepKey` on the class subscription fields | yes |

Not sure, and why: (1) whether creating `option` documents under a second question fires main-app triggers (consensus, live synthesis, notifications) that must be switched off for this game kind: I read the types, not every trigger. If they cannot be switched off cheaply, raw and class needs become operational docs (`classNeeds/…`) and this spec's labels do not change. (2) `classPostProposal` gives each co-author an automatic +1 evaluation; this game has no ratings, so that write must not happen here. (3) Whether valibot strips or rejects unknown keys for deployed clients: the code comments treat every new picklist value as breaking, so all new fields are optional strings or numbers.

## 3. Labels
One name per concept. (?) = Hebrew proposed here, needs a native read. All keys go in the app's own locale files, 7 languages (`apps/join-class/src/lib/locales/needs/{he,en,ar,de,es,fa,nl}.ts`, read with `t()`; this app does not use `shared-i18n` or `useTranslation`).
| Concept | EN label | HE label | i18n key | Route segment | Code type | Synonyms to retire |
|---|---|---|---|---|---|---|
| The run | Game | משחק | `lesson.*`, `console.*` (kept) | `m`, `t` | `lessonPlan`, `classLesson` | שיעור (mock: "קוד השיעור", "השיעור כבר התחיל") |
| This game kind | Needs from the students | צרכים מהתלמידים | NEW `needs.kind_name` (planning: `classPlan.kind.needs`, the same words) | "פיצוח הצרכים" is the project's name only | `classGameKind: 'needs'` | — |
| Step | Step {{n}} of 9 | שלב {{n}} מתוך 9 | `step.*` (kept) | — | `NeedsStepKey` | "סבב", "צעד" for a step |
| Step 1 | Students are joining (teacher) / Waiting (student) | התלמידים נכנסים / ממתינים למורה | `console.step.waiting`, `step.waiting` (kept) | — | `waiting` | מצטרפים |
| Step 2 | Opening | פתיחה | `step.opening` (kept) | — | `opening` | סרטון פתיחה as the step name |
| Step 3 | Choose a side | בחירת צד | `step.side` (kept) | — | `side` | הדילמה, "איפה אני עומד" as the step name |
| Step 4 | Dividing into groups | חלוקה לקבוצות (?) | NEW `needs.step.tables` | — | `tables` | "חלוקה לשולחנות" in this game |
| Step 5 | Needs | צרכים | NEW `step.needs` | — | `needs` | — |
| Step 6 | Choosing needs | בחירת צרכים (?) | NEW `step.needsPick` | — | `needsPick` | "מה הכי חשוב לך", דירוג |
| Step 7 | Group proposal | הצעת הקבוצה (?) | NEW `step.groupProposal` | — | `groupProposal` | `step.proposals` "הצעות" (the other game's step) |
| Step 8 | Compare | השוואה | NEW `step.compare` | — | `compare` | הצבעה, דירוג |
| Step 9 | Results | תוצאות | NEW `step.results` | — | `results` | סיכום (the other game's step) |
| Step clock | {{time}} left · Finishing · The clock is stopped · Time is up | נשארו {{time}} · מסיימים · השעון עומד · הזמן נגמר | NEW `needs.clock.left`, `.ending`, `.stopped`, `.over` | — | `clock.endsAt`, `clock.stoppedAt` | טיימר, שעון אוטומטי |
| Stop / run the clock | Stop the clock / Run the clock | עצירת השעון / הפעלת השעון (?) | NEW `needs.clock.stop`, `.run` | — | — | השהיה, עצירה: those mean `console.pause` "השהיית המשחק" (C5) |
| Add a minute | + minute | + דקה | NEW `needs.clock.add` | — | — | — |
| Back one step | Step back | שלב אחורה | NEW `needs.bar.back` | — | — | — |
| Forward from a round (steps 5, 7) | Go on to writing | מעבר לכתיבה | NEW `needs.bar.open_write` | — | — | opening the next step from a round: it would skip the writing |
| Forward one step | Open the next step: {{name}} | פתיחת השלב הבא: {{name}} | existing next-action keys | — | — | the mock's per-step verbs (מקרינים סרטון, מושיבים בשולחנות…) |
| Step popup button | Go to this step · The class is already at this step | מעבר לשלב הזה (?) · הכיתה כבר בשלב הזה | NEW `needs.peek.go`, `.here` | — | — | "עבור לשלב זה" (gendered singular; Class copy does not gender the teacher) |
| Step popup text (P9) | About this step | על השלב (?) | NEW `needs.peek.<step>.body` | — | — | — |
| Late QR caption | Late? Scan and join | איחרתם? סורקים ומצטרפים | NEW `needs.late.qr` | `c/:code` | — | — |
| Group | Group · Your group | קבוצה · הקבוצה שלך | NEW `needs.group`, `.mine` | — | `ClassTable` + `name` | צוות; "שולחן" as the one who writes, sends or wins |
| Table (the place) | Table {{n}} | שולחן {{n}} | `table.header` (kept) | `table/:n` | `ClassTable.n` | "שולחן" without a number |
| Student with no group | No group yet | עוד בלי קבוצה (?) | NEW `needs.group.none` | — | — | "ללא שולחן" in this game |
| Question to solve | The question to solve | השאלה לפתרון | `plan.challenge.title` (kept) | — | `classRole: challenge` | הדילמה, האתגר |
| Raw need | My need | הצורך שלי | NEW `needs.raw.mine`, `.prompt`, `.hint`, `.sent` | — | `RawNeed` | "צורך" alone for a student's own sentence |
| Class need | Need · The class's needs | צורך · צרכי הכיתה | NEW `needs.board.title`, `.item` | — | `ClassNeed` | לוח הצרכים, נושא |
| Mix | Mix the needs · Mixing… · Mix again | ערבוב הצרכים · מערבבים… · ערבוב מחדש (?) | NEW `needs.mix.go`, `.running`, `.again`, `.failed` | — | `mix.status` | איחוד, סינתזה, קיבוץ |
| Need choice | My 3 needs · Choose the 3 that matter most to you | 3 הצרכים שלי (?) · בחרו את 3 הצרכים שהכי חשובים לכם | NEW `needs.pick.title`, `.lead`, `.left`, `.replace`, `.confirm` | — | `NeedChoice` | דירוג, "דירגו" (in Class it means rating with faces), העדפות |
| Need points | {{n}} points | {{n}} נק׳ | NEW `needs.points` | — | `ClassNeed.points` | ציון, משקל |
| Round (its title is the question the group talks about, the same on the phone and the stage) | What do you need from the solution? · What solution would answer the needs? | מה אתם צריכים מהפתרון? · איזה פתרון יענה על הצרכים? | `needs.round.talk`, `.ideas` | — | `spokenUids` | "דיבור חופשי" |
| Speaker | {{name}} is speaking · Your time · Your turn in {{time}} | {{name}} מדבר/ת · הזמן שלכם · התור שלכם בעוד {{time}} | `proposals.talk.speaking`, `turn.answer_mine` (kept), NEW `needs.round.in` | — | `speakerUid`, `speakerEndsAt` | "עכשיו בתור", "התור שלך לדבר", שעון אישי |
| Break between turns | Get ready: your turn is next · Next: {{name}} | מתכוננים: מיד התור שלכם · מיד התור של {{name}} | NEW `needs.round.ready_mine`, `.ready_other` | — | `turnGapSeconds` | הפסקה, המתנה |
| Group proposal | Our proposal · {{group}}'s proposal | ההצעה שלנו · ההצעה של {{group}} | NEW `needs.proposal.ours`, `.of` | — | option + `classTable.shared` | פתרון, תשובה, רעיון |
| Pen | {{name}} is writing · I want to write | {{name}} כותב/ת · אני רוצה לכתוב | `answer.live_one`, `proposals.write.claim` (kept) | — | `writerUid` | — |
| Word limit (P1) | {{n}} of {{max}} words | {{n}} מתוך {{max}} מילים | NEW `needs.proposal.words`, `.too_long` | — | — | — |
| Proposal check | Check the proposal · Answers {{n}} of {{total}} needs · Still unanswered: … · The text changed. Check again | בדיקת ההצעה (?) · עונה על {{n}} מתוך {{total}} צרכים · עדיין בלי מענה: … · הטקסט השתנה. בדקו שוב | NEW `needs.check.go`, `.result`, `.missing`, `.stale`, `.failed` | — | `ProposalCheck` | ציון, ניקוד |
| Send | Send our proposal · Sent. You can still improve it | שליחת ההצעה שלנו (?) · נשלח. אפשר עוד לשפר | NEW `needs.proposal.send`, `.sent` | — | — | "שולחים את ההצעה" |
| Placement | Drag a proposal to the need it answers best (tap: a proposal, then a need) | גוררים הצעה אל הצורך שהיא עונה עליו הכי טוב | NEW `needs.compare.lead`, `.tap`, `.left`, `.done` | — | `Comparison.placements` | הצבעה, לייק, ציון |
| Winner | The winning proposal | ההצעה המנצחת | NEW `needs.results.winner` | — | `results.winnerId` | — |
| Need champion | Champion of the need | אלופת הצורך | NEW `needs.results.champion` | — | `results.champions` | — |
| The class goal (P6) | Class goal: {{n}}% of the need points | יעד הכיתה: {{n}}% מנקודות הצרכים | NEW `needs.goal` | — | `goalShare` | השער (in this game kind; Tal, D21) |
| Talk question (P8) | Question for the talk | שאלה לשיחה | NEW `needs.results.talk` | — | `results.talkNeedId` | — |
| Latecomer | Joining late · We added you to a group | מצטרפים באיחור · צירפנו אותך לקבוצה | NEW `needs.late.title`, `.lead`, `.seated` | `c/:code` | `joinedStepKey` | מאחר |
| Teacher-only texts | What they wrote | מה כתבו | `console.texts` (kept) | `?view=texts` | `ConsoleView 'texts'` | — |

Rules behind the table:
- **All groups speak for the same round (Tal, 2026-12-27).** The round is group size × speaking time + 5 s between two turns. When the class does not divide (21 in pairs), one group has one more and shares the same round equally: 60 s each in a pair, 38 s each in the group of three, all ending together. During the break no name is marked on the stage. A game that started before this rule has no `turnGapSeconds` and runs as it did.
- **Group and table are one record with two faces.** "קבוצה" (with its name) is who: it sits, writes, sends, wins. "שולחן N" is where: it appears only as a locator, always with its number, on the tables step, the late "seated" card, the phone badge and the teacher's group card. No sentence makes a table act. This is a scoped exception to `join-class-tables-merge.md`, which retires "group" (C2).
- **הצעה is the only noun for what a group writes.** "פתרון" stays only inside the fixed name "השאלה לפתרון" and in the need prompt ("מה חייב להישמר, כדי שהפתרון יהיה טוב בשבילך?" (?)), where no proposal exists yet.
- **צורך unqualified is always a class need.** A student's own sentence is "הצורך שלי" / "הצורך שכתבתם".
- **שלב is a game step; סבב is everyone speaking once; a student's minute is "הזמן שלכם".** Step parts have no noun; they show as the existing read-only marker מדברים › כותבים.
- **בחירה, not דירוג**, for the three needs.

## 4. Hierarchy (per role)
Role: student (home = `/m/:mid`, one screen that follows the class's step; no menu, no back)
```
0 /c/:code  Code and name (also the latecomer's way in)
0 /m/:mid   The current step
1   Step 1 Waiting
1   Step 2 Look at the screen
1   Step 3 Choose a side
1   Step 4 Your group
1   Step 5 Needs: speaking round › write my need
1   Step 6 Choosing needs: needs are being prepared › my 3 needs
1   Step 7 Group proposal: ideas round › our proposal (pen or read) with its check
1   Step 8 Compare
1   Step 9 Results
1   Late path, before the step: side › my 3 needs (only if the class's needs exist) › "we added you to a group"
1   Standing states: loading, slow network, no connection, game paused, game ended
```
Role: teacher (home = `/t`, unchanged)
```
0 /t                          Home ("פתוחים עכשיו" → straight to a game)
1   /t/plans/:planId          Game plan
2     /t/:mid                 Game screen = the projected screen: stage + navigation bar
3       Step popup            (over the game screen, from a step circle)
3       /t/:mid/table/:n      One group (sheet)
3       עוד בשלב הזה           step menu: divide again, edit the needs, mix again, show video 2
3       עוד                   game menu: מה כתבו (teacher only), QR large, game settings, pause the game, end the game, full screen
```
Depth: 3 from home through a plan, 2 from "פתוחים עכשיו".

## 5. Navigation model
- **Global (teacher): the navigation bar, always at the bottom of `/t/:mid`.** Fixed order of regions: (1) nine step circles, current marked; (2) one status line, numbers and nouns only, never a name; (3) the clock; (4) stop / run the clock; (5) + minute; (6) step back; (7) the one primary: "פתיחת השלב הבא: {{name}}", or the step's own work first (step 5: "ערבוב הצרכים"; step 6 in review: "פתיחת הבחירה לכיתה" (?); step 9: "סיום המשחק"). The existing rule "one primary, the step's work first" is kept.
- **Step circle → popup (D17).** Any circle opens a popup: step name, "שלב n מתוך 9", its length, the description (P9), and one button "מעבר לשלב הזה". On the current step the button is replaced by "הכיתה כבר בשלב הזה". A step whose input does not exist yet shows why instead of the button: no groups ("עוד אין קבוצות"), no class needs ("עוד אין צרכי כיתה"), fewer than 2 sent proposals for Compare (Tal, 2026-12-22: two are enough), no comparison for Results. A move back states in the popup what is kept and what restarts (§6.5). The popup is the confirm; there is no second dialog.
- **Always on the stage: the join QR with the six digits**, large at step 1, small from step 2 on, with "איחרתם? סורקים ומצטרפים". It is the game's one join link (`/c/:code`); the server decides from the step whether the student is late.
- **Global (student): none.** The phone shows the step name, "שלב n מתוך 9", the clock and the badge "{{name}} · {{group}} · שולחן {{n}}". The class's step moves the phone.
- **Local:** the read-only part marker (מדברים › כותבים) at steps 5 and 7.
- **Contextual:** group card → group sheet (move a student, free the pen). "עוד בשלב הזה" and "עוד" as in the existing console.
- **Back paths:** student: none needed, every screen is replaced by the next step. Teacher: popup and sheets close to the game screen; the bar's home icon returns to `/t` with the existing leave rule for a running game.
- **Private door:** "מה כתבו" (raw needs with authors if allowed, refused texts) opens from "עוד" only, is marked "למורה בלבד", and is never part of the stage.
- **Deep links and URL shape:** `/c/:code` join; `/m/:mid` student; `/t/:mid` game screen; `/t/:mid/table/:n` group sheet; `/t/:mid?view=texts` teacher-only texts; `/t/:mid/screen` opens the same game screen in full screen (kept so old habits and bookmarks work; no second layout). Steps and the popup have no route: screens are keyed by step, never by URL (existing rule).

## 6. Task flows
### 6.1 Timer rule for every screen
The clock is `endsAt` on the server; a phone shows `endsAt − server now` and never counts by itself. The last 10 seconds read "מסיימים". When time ends the server moves the step; nobody presses anything. What each step does at that moment:
| Step (seconds) | When the clock ends |
|---|---|
| 1 Waiting (120) | Clock is idle until the teacher presses "התחלת המשחק" (?) once. At 0: step 2. Students still typing a name follow when they finish |
| 2 Opening (video length, or a cap) | Step 3. A playing video stops |
| 3 Side (90) | Step 4. A student with no side is seated as "middle" and is not asked again |
| 4 Tables (120) | Step 5. Anyone unseated is seated by the latecomer rule |
| 5 Needs (round 190 + write 90) | The round hands the floor on by itself, with 5 s between two turns for the next student to prepare. At 0: the box locks; a non-empty draft is sent as it is; needs arriving in the next 5 s are still taken; then the mix starts by itself |
| 6 Choosing needs (mix ≤ 20 s, review, pick 150) | The pick clock starts when the needs open to the class, not while mixing. At 0: step 7. Fewer than three picked: what was picked counts with its points |
| 7 Group proposal (round 190 + write 480) | Step 8. A group's last sent version stands. Never sent: the draft is taken as sent if it is not empty and within the word limit; else the group has no proposal in Compare. The server checks every final version once (for the projected numbers) |
| 8 Compare (300) | Step 9. Placements made count; an empty slot is "not judged", never "none" |
| 9 Results (300) | Nothing moves. Clock reads "הזמן נגמר". The game ends only on "סיום המשחק" |

### 6.2 Student, the whole game (0 navigation taps; the actions are the taps)
1. `/c/:code` — type the code or scan, type a name.
2. Waiting — wait; the phone loads the rest of the game here and says when it is ready.
3. Look at the screen — nothing to do.
4. Choose a side — pick one of five stops, "אישור". Changeable until the step ends.
5. Your group — read the name and "שולחן N", go and sit.
6. Needs — speak when "הזמן שלכם" shows; then write one sentence, "שליחה".
7. Choosing needs — tap up to three needs (a picked need rises; a fourth replaces the third; arrows reorder), "אישור". Every tap is saved.
8. Group proposal — speak in the ideas round; then "אני רוצה לכתוב" or read the pen holder's text; after the pen time (rule "זמן עם העט לכל תלמיד", 1:30 by default, or no limit) the pen moves by itself to the next student of the group (Tal, 2026-12-22); "בדיקת ההצעה"; "שליחת ההצעה שלנו". Any member may check and send.
9. Compare — place one of three proposals under each of my needs (drag, or tap a proposal then a need), "סיימתי".
10. Results — read the group's place and the need it won.
Top three tasks and their step counts from the step's screen: write a need 2 (type, send); pick three 4 (three taps, confirm); compare 4 with drag, 7 with taps.

### 6.3 Teacher, the whole game (minimum 2 presses)
1. Home → "פתוחים עכשיו" → the game screen at step 1; the class scans.
2. "התחלת המשחק" — the clock starts; every step now moves by itself.
3. Step 2: optionally "עוד בשלב הזה" → show video 2.
4. Step 6: read the mixed needs aloud; optionally edit one; the pick opens by itself when the review time ends, or on her press.
5. Step 9: lead the talk; "סיום המשחק".
Any time: stop the clock, + minute, step back, the primary, or a circle → "מעבר לשלב הזה". Move a student: group card → sheet (existing).

### 6.4 Latecomer (2 to 5 taps after the name)
| Class is at | Asked | Then |
|---|---|---|
| Steps 1–3 | Nothing extra: not late | The class's step |
| Step 4, step 5 | Side (P3) | Seated; "צירפנו אותך לקבוצה" with name and table; then the class's step. In the round: added at the end of the speaking order if it is still running, else listens. In writing: writes a need if time is left |
| Step 6, mixing or review | Side | Seated; waits for the needs with the class |
| Step 6, pick open | Side | Seated; the class's own pick screen (no separate question) |
| Step 7 | Side, then my 3 needs | Seated; joins the group's shared text as a reader; may take the pen |
| Step 8 | Side, then my 3 needs | Seated (for Results); gets a comparison set that excludes the new group |
| Step 9 | Nothing | Results for the class, with no group card; not seated |
Seating is by the server: P5 or random, same screens. A latecomer may take a group one over the seats setting; if the teacher wants otherwise she moves them. Whether their three needs add points is P4; the choice is stored either way. Until seated they are not in any "n of m" count.

### 6.5 Teacher goes back after students acted
Nothing a student wrote or chose is ever deleted by a move. The step entered gets its full time again, running.
| Back to | Kept | Open again | Restarts or becomes invalid |
|---|---|---|---|
| 1, 2 | Everything | — | — |
| 3 Side | Groups | Sides of students not yet in a group | A changed side never reseats anyone |
| 4 Tables | Groups and names | "חלוקה מחדש" in the step menu, with a confirm; refused once any group has a draft | — |
| 5 Needs | Raw needs, class needs, choices | Writing or editing my need | A need written after the mix is not in the class's needs unless she presses "ערבוב מחדש". Mix again replaces the class needs: choices, checks and comparisons are cleared, proposal texts stay. The popup says so |
| 6 Choosing needs | Class needs, proposals, checks | Choices | Points recompute. A student who drops a need loses the placement under it |
| 7 Group proposal | Texts, versions, choices | Pen, check, send | If any group sends a new version, Compare starts over for everyone on re-entry; else placements are kept |
| 8 Compare | Placements | Placements | Results are hidden on phones and recomputed on re-entry to 9 |

### 6.6 Other cases
- **Reconnect or reload mid-step:** `/m/:mid` paints the frame from cache, reads the one game doc and lands on the class's current step with own state from the server: sent need, saved picks, the group's draft, saved placements. An unsent need draft is kept on the phone and offered again if step 5 is still writing. The clock is right at once (server moment). A phone that comes back with a new identity enters as a latecomer; the old seat stays and counts as a member who left.
- **No need sent:** nothing is asked later; the student picks and compares like everyone. The "כתבת" mark is simply absent.
- **Fewer than three picked:** their points count as picked. In Compare, if P2 holds, the missing rows are filled with the class's highest-point needs so everyone judges three; if P2 does not hold, everyone gets all rows.
- **A member leaves:** their minute runs out by the clock, or the group skips it with the existing "לעבור הלאה". A held pen frees on disconnect (existing) and the draft stays. A group of one keeps playing and is marked "אדם אחד בשולחן" on the teacher's card (existing); nothing merges by itself. A group with no phone left keeps its sent proposal in Compare.
- **Teacher moves a student between groups at step 7 or 8:** choices stay with the student; "not my group's proposal" means the group at the moment the set was dealt.
- **Mix fails or is late (40 s):** one automatic retry, then the stage offers "ערבוב מחדש" and "בחירת הצרכים ביד" (?): she ticks up to 10 raw needs. The step clock does not run meanwhile; phones say "מכינים את צרכי הכיתה".
- **Check fails:** "לא הצלחנו לבדוק. אפשר לשלוח בלי בדיקה" (?); sending never depends on a check.
- **Game paused ("השהיית המשחק") or ended:** existing full-screen states; the clock stands. A game that ended with results keeps them on the teacher's stage, each group with its members (Tal, 2026-12-28).

## 7. Screen inventory
Title rule for every screen (Tal, 2026-12-27, Trello hXL9NFBO: "it isn't clear what it is about, the title gets lost"): from the opening to the results the title is the question to solve (`game.question`), on every phone and on the stage. The step's name and number are small above it; the step's own question or instruction is the second line; the name and group are plain words. A phone shows two lines and a tap opens the rest; the stage shows up to three. The stage leaves it out only where the question already fills it (an opening without a video, a paused or ended game). While the class comes in there is no title yet.

Loading rule for every screen (the last class waited over a minute): the frame (step name, step n of 9, clock, badge) paints from cache and from the last known game doc before any network answer. No screen waits for a call to show its frame. After 4 s without data the body says "הרשת איטית. ממשיכים לנסות" (?); with no connection "אין חיבור. מה שכתבתם נשמר בטלפון" (?) and the action stays enabled where the write can queue. The clock keeps running in all three. The Waiting screen is where the rest of the game is fetched; it reports "ready" so the teacher's status line can read "{{n}} נכנסו · {{k}} מוכנים" (?).
| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| S0 Code and name | `/c/:code` | Get into the game | Code field | "מחפשים את המשחק" | Unknown code, too many tries, offline (existing keys) | Ended game: "המשחק הסתיים" | Goes to `/m/:mid` |
| S1 Waiting | `/m/:mid` | Wait, and load the game | — | "מכינים את המשחק בטלפון" with progress | Load failed: retry by itself, says so | Renamed or removed by teacher (existing) | "המשחק מוכן. מחכים למורה" (?) |
| S2 Look at the screen | `/m/:mid` | Send eyes to the projector | — | Frame only | — | — | — |
| S3 Choose a side | `/m/:mid` | Pick a side | Nothing picked | Sides text from the game doc; own side pending | Save failed: retries, keeps the pick | Sides locked: shows the pick, read-only | "בחרתם. אפשר לשנות עד שהזמן נגמר" (?) |
| S4 Your group | `/m/:mid` | Know the group and the table | "עוד בלי קבוצה": seated by itself within seconds | "מחלקים לקבוצות" | Still unseated after 10 s: says the teacher sees it | — | Name, table number, members' names (no side marks) |
| S5a Speaking round | `/m/:mid` | Speak for my minute, listen otherwise | Group of one: skips to writing | Frame + "מי מדבר" pending | Speaker state lost: shows the step clock only | No group: the late path | "דיברתם" |
| S5b My need | `/m/:mid` | Write one sentence | Empty box with the prompt | Box usable at once (local) | Refused by the language check: stays, says why. Send failed: queued | Time over: locked | "נשלח. מחכים לצרכי הכיתה" |
| S6a Needs are being prepared | `/m/:mid` | Wait for the class's needs | — | "מכינים את צרכי הכיתה" | Mix failed: "בודקים את צרכי הכיתה עם המורה" | — | Turns into S6b |
| S6b My 3 needs | `/m/:mid` (also the late path) | Pick and order three | 0 picked: "נשארו לבחור 3" | Needs from the game doc; own picks pending | Save failed: retries, the picks stay on screen | Time over: read-only | "בחרתם. אפשר לשנות עד שהזמן נגמר" (?) |
| S7a Ideas round | `/m/:mid` | As S5a | As S5a | As S5a | As S5a | As S5a | — |
| S7b Our proposal | `/m/:mid` | Write, check and send one text | Empty draft, pen free: "מי כותב ראשון?" | Draft pending: box locked with "טוענים את ההצעה" | Check failed; send failed (queued); over the word limit | Not the pen holder: read-only live text | "נשלח. אפשר עוד לשפר"; after time: read-only |
| S8 Compare | `/m/:mid` | Place a proposal under each need | No set (fewer than 2 proposals in class): "אין מספיק הצעות להשוואה" (?) | "מחלקים הצעות" | Placement not saved: retries, stays on screen | Time over: read-only | "סיימתם. מחכים לתוצאות" |
| S9 Results | `/m/:mid` | See how the group did | No group (late at 9): class results only | "מחשבים תוצאות" | Results missing: retry by itself | — | Stays until the game ends |
| L1–L3 Late path | `/m/:mid` | Side, my 3 needs, "we added you" | L2 absent when no class needs exist | Each as S3 / S6b | Seating failed: "עוד רגע" and retry; never "wait for the teacher" | Ended game | Lands on the class's step |
| T Game screen (stage + bar), per step | `/t/:mid` | Show the room where the game is and let her steer | Step 1 with 0 students: code and QR only | Frame, bar and clock at once; numbers show "…" until read | Step move failed: the bar says so and keeps the old step; clock unknown: "השעון לא מסונכרן" (?) | Not her game: `NotYourLesson` (existing) | Ended: results stay, primary "חזרה אל {{plan}}" |
| T-peek Step popup | over `/t/:mid` | Describe a step and move there | — | — | Move refused: reason in the popup | Input missing: reason, no button | Closes on move |
| T6 Needs review | stage of step 6 | Read and edit the class's needs before the pick; see which students' sentences joined each need (brief D30) | No raw needs at all: "אף אחד לא כתב צורך" + "+ דקה" / write needs by hand | "מערבבים…" with a count of raw needs | Mix failed: mix again / pick by hand | — | "הבחירה פתוחה לכיתה" |
| T-group One group | `/t/:mid/table/:n` | Fix one group: move, free the pen | Group of one, marked | Names pending | Move failed | — | Closes |
| T-texts What they wrote | `/t/:mid?view=texts` | Teacher-only reading of raw needs and refused texts | "עוד לא כתבו" | List pending | — | Never on the stage; a line says the room can see this screen if it is projected | — |

## 8. Findability
- **The class's needs on a phone (10 rows).** One list, no search. Order: my picked needs first, in my order (the Tables rule, `orderTopics`), then the rest in a fixed order that is the same on every phone and on the stage, by the need's number, never by points (points would pull everyone to the same three). Each need keeps its number 1–10 everywhere: stage, phone, compare, results. The need my own sentence joined carries "כתבת".
- **Proposals in Compare (3).** Three proposals with fixed letters א, ב, ג for this student only; the letter is the handle on the slot once placed. No names until Results. If P2 fails and there are 10 rows, rows are grouped: my three first, then the rest by number.
- **Teacher stage.** Groups by table number. Needs by number. At Results, proposals by place; champions by need points.
- **Raw needs for the teacher ("מה כתבו").** Grouped by the class need each joined, with a group "לא שויך" for anything left out.

## 9. Open questions and assumptions

Settled by Tal on 2026-12-21 after this spec was written (brief D19 to D23): C1, a run is "משחק" and preparing it is "תכנון משחק"; C8, side privacy is kept, no per-person side marks; C9, "יעד הכיתה"; C11, "בלי מכשיר" ignored for now; P1, 45 words.

Brief proposals, and how the structure holds either way:
| # | If yes | If no |
|---|---|---|
| P1 word limit: SETTLED by Tal (D23), 45 words | Counter and "too long" state on S7b | Not applicable. The 280-character cap (`CLASS_PROPOSAL_MAX_LENGTH`) must be raised for this game kind so it never cuts 45 words (C13) |
| P2 judge only my three | S8 has 3 rows | S8 has 10 rows, grouped (§8) |
| P3 late before the needs exist: side only | As §6.4 | L2 is replaced by "write a need" when the step still allows |
| P4 late choices add points | Points can move during step 7; the stage must not treat them as final before step 8 | `countsInPoints: false` on the choice |
| P5 smallest group lacking the side | Server rule only | Random; same screens |
| P6 goal 80% | "יעד הכיתה" on stage and results | Remove the label |
| P7 unmet-need penalty | Scoring only; S7b's result line needs one more sentence | — |
| P8 talk question from the least-answered need | `results.talkNeedId` | Teacher picks the need at step 9 |
| P9 teacher-voiced step text | `needs.peek.<step>.body` written for her | Same key, other text |

From the brief: who names the group (assumed: the system, from a list in the locale files; a group cannot rename itself); group size when the class does not divide (assumed: sizes differ by at most one, existing engine promise; minimum for a shared proposal is 1); whether the teacher sees raw needs with authors (assumed: yes, only in "מה כתבו"; the stage shows raw needs without names); status line (assumed: numbers and nouns only).

Assumptions of this spec: A1 step 1's clock starts on one teacher press, not when the game is created. A2 the pick clock starts when the needs open to the class. A3 a draft is taken at time-end (needs and proposals). A4 Results never auto-ends the game. A5 a back move gives the step full time, running. A6 Compare needs at least 3 sent proposals. A7 a group's place is shown to every group, including the last; worth a second look by the UX and ethics pass. A8 the language check that guards proposals today also guards raw needs. A9 students without a device are out of scope (D1); the "בלי מכשיר" controls are hidden in this game kind (C11). A10 a game of this kind cannot be connected to a Tables registration, because connecting removes the Side step (C18). A11 speaking time is the round length divided by the group size (3 → 60 s, 4 → 45 s); D14's "full minute" holds only for groups of three.

Conflicts with existing specs and code:
- C1 The mock says "שיעור" for the run; the 2026-12-17 glossary says "משחק". This spec follows the glossary.
- C2 `join-class-tables-merge.md` retires "group" as a synonym of table; D5 needs both. Resolved by the two-faces rule (§3), for this game kind only.
- C3 D17 lets her jump to any step; `join-class-teacher-console.md` decision 2 says later steps are not tappable and forward is one step at a time. Here the popup is the guard, plus the input checks in §5. Decide whether the old game gets the popup too.
- C4 D16 "one screen, as today": today there are two, `/t/:mid` (teacher look, private data such as "מה כתבו" and refused texts) and `/t/:mid/screen` (projector, whose controls "drive nothing in the lesson"). `surface.ts` takes the look from the route alone; a night-look game screen at `/t/:mid` needs the look to depend on the game kind.
- C5 D15 "pause the clock" is not the existing "השהיית המשחק", which covers every phone with a paused screen and, by decision 1 of the console spec, is always visible. Here: stop-the-clock is in the bar; pause-the-game moves into "עוד".
- C6 `LessonStepKeySchema` is a picklist inside `LessonPlan`; new step keys in `lessonPlan.steps` break strict parses of deployed clients and functions. Hence the separate `classNeedsGames` doc with string keys; `lessonPlan` keeps `status` only.
- C7 Step moves are written by the teacher's browser today (`setLessonStep` → `setMainStatementSetting`, then `setPowerFollowMe`). A server-owned clock (D13, risk 4) needs a callable and a server timer; a sleeping laptop must not stop the game.
- C8 The mock shows each seat's side as a shape per table on the stage and each tablemate's shape on the phone. `classSides` is owner-only and the teacher must never see which side a student chose; with groups of three the shapes identify people. Here: no side marks per person anywhere; the stage shows class totals only, under `CLASS_SIDE_MIN_SHOWN`.
- C9 The mock says "יעד הכיתה"; console decision 5 retired "יעד" for "השער". SETTLED by Tal 2026-12-21 (D21): this game says "יעד הכיתה".
- C10 A latecomer today lands in "ללא שולחן" and reads "עוד אין לכם שולחן. חכו למורה"; D18 seats by itself. Sides lock today only at Vote and Summary (`CLASS_SIDE_LOCKED_STEPS`); here they lock on being seated.
- C11 D1 (own phone only) against the built "בלי מכשיר" flow. SETTLED by Tal 2026-12-21 (D22): ignore "בלי מכשיר" for now in this game kind.
- C12 The brief's tables of three: `DEFAULT_TABLE_SIZE` is 7 and `MIN_TABLE_SIZE` 3. The game kind must set seats to 3 by default.
- C13 Proposals today: one per student, taken with a pen, auto +1 for co-authors, rated with faces, 280 characters. Here: one per group, no rating, a word limit.
- C14 Speaking today is claimed ("אני רוצה לדבר") with a default of 120 s; here the order is fixed by the server and the floor passes by the clock.
- C15 "דירגו / מדרג" in the mock for picking needs; in Class it means rating with faces.
- C16 The Opening step today holds text and up to 5 videos and shows the introduction on the phone; the brief wants one or two videos and "look at the screen". D3's "five stops" on the side screen was not verified in code: `classSides` stores 0–100.
- C17 The task's house rule names `useTranslation()` and `shared-i18n`; this app is Mithril with its own `t()` and seven locale files per folder.
- C18 Tables registration bridge removes the Side step (`sideStepRemoved`).
- C19 `stepFollowMePath` and Join's follow-me are how phones are gathered today; with the game doc as the source of the step they are redundant for this kind and must not fight it.

## 10. Handoff to UX
Fixed by this spec: the nine steps, their names and order; the step parts; the timer-end rule per step; the bar's regions and their order; the popup's content and its refusals; the one private door; that no person's side, need choice or placement appears on any screen but their own; the labels in §3 and the group/table rule; the need numbers 1–10 as the stable handle; the late path per step; what a back move keeps; the three-layer loading rule and that the Waiting screen is the loading place; routes.
Yours to decide: how the clock looks on a phone and on the stage and how "מסיימים" is signalled (not colour alone); how nine circles fit a phone-sized teacher screen; whether the popup is a sheet or a dialog; how small the QR can be and still scan from the back row; how group name and table number share the badge; the pick interaction's motion (rise to top, replace third) on a list of ten; drag and its tap fallback, and how a held proposal is shown; how the read-only live text and the pen hand-over look; how the check result lists unanswered needs without reading as a grade; how last place is shown at Results (A7); the look of the loading, slow and offline states; what the stage shows while the mix runs; RTL details of the clock digits and the part marker.
