# Class: Game planning ("תכנון משחק") and games ("משחקים") for the teacher — IA spec

> How a plan starts a game (§4, decision 4) is replaced by `join-class-start-from-plan.md` (2026-12-27).

Status: draft
Date: 2026-12-21
Supersedes: `join-class-teacher-home.md` §12 hierarchy lines "תוכניות המשחק" and "ארכיון" on `/t` (they move, §4); `join-class-lesson-settings.md` §4 only where a game kind changes the list of parts (§2.4). Nothing else.
Brief: `docs/design/join-class-needs-game.md` §10 (kinds A and B) and §11 (planning interface).
Reads with: `join-class-needs-game.md` (playing the game: steps, the game screen, results), `join-class-teacher-home.md` (glossary, home, start form §13, plan page §14), `join-class-lesson-plan.md` (objects, data), `join-class-lesson-settings.md` (the editor's parts), `join-class-remove-lessons.md` (archive rules).
Read in code: `apps/join-class/src/index.ts` (routes), `views/teacher/{TeacherHome,homeSections,HomeCreate,LessonPicker,ClassForm,PlanOverview,planSections,PlanScreen,planParts,consoleBack}.ts`, `lib/{classPlans,planTree,teacherHomeLists,lessonCore}.ts`, `lib/locales/**/he.ts`, `packages/shared-types/src/models/classroom/{classPlanModel,classGameSnapshot}.ts`, `StatementSettings.ts`.

Tal: the teacher needs "תכנון משחק" and "משחקים", "in a clear way, and it must be clear how he plans the game", and the interface "must handle a game like that [kind B] and the game we created here [kind A]".

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Teacher (Hebrew first, phone or laptop, not technical, often minutes before class) | Prepare a game once, know it is ready, run it with each class, find what each class did | Another teacher's game plans; words like snapshot, kind id, seconds; a start button that does nothing |
| Co-teacher of a school class | Open the games of that class and their results | The owner's game plan (the plan is hers alone); edit, duplicate or archive on a plan she does not own |
| Teacher waiting for approval | Plan, and run a game with a class she types | "כיתה חדשה" (unchanged rule) |
| Student, projected class | Not on these screens | Everything here, except the step note (§9 Q4) |

Assumption: the least expert reader has never seen a game run. Every field must make sense without the game screen.

## 2. Object model

### 2.1 Decision: the needs game is a new kind of the existing activity, not a new object
The existing chain stays: **game plan** `classPlans/{planId}` (`ClassPlan`) 1–n **activity** `classPlans/{planId}/games/{gameId}` (`ClassGame`, holding `snapshot`) 1–n **game** (the run: a question Statement with `statementSettings.classLesson` and `lessonPlan`, built by `classStartLesson` from the snapshot) n–1 **class**.

Evidence that extending is right:
- The start (`classStartLesson`, `ClassForm`), the name of a run (`composeLessonName`), class homes, co-teachers, the home lists (`teacherHomeLists.ts`), the plan page (`planTree.ts`), archive and permanent delete all hang on plan → activity → game. A second object would need a second copy of each, and two lists the teacher must tell apart.
- A run already stores its own step list (`lessonPlan.steps`, "a lesson keeps the list it was created with"), and a run already keeps a copy of what it was started from. "One plan, many games, edits do not reach old games" exists.
- The sibling spec puts the kind on the run (`statementSettings.classGameKind`) and on `ClassGameSettingsSchema`, "so a prepared activity carries it". Absent = today's game.

So: **kind is a property of the activity** (code `ClassGame.snapshot.settings.classGameKind`, plain string). A plan made through this spec has one activity, so on screen the kind reads as the plan's kind and the word "פעילות" never appears (existing folding rule, teacher-home §14).

### 2.2 Objects
| Object | Meaning | Stored | Cardinality | Lifecycle |
|---|---|---|---|---|
| Game plan (תוכנית משחק) | What she prepares | `ClassPlan` + its activities | teacher 1–n | **missing** (required fields empty) → **ready**; either may be archived → restored / deleted for good. Missing/ready is computed, never stored (one shared function, used by the client and by `classStartLesson`) |
| Activity (פעילות) | One playable part of a plan; carries kind, content, rules, steps | `ClassGame.snapshot` | plan 1–n (new plans: 1) | as the plan |
| Game kind (סוג המשחק) | Which game the activity is | `snapshot.settings.classGameKind`: absent (today's game), `'needs'` (A), later `'budget'` (B) | 1 per activity | chosen at creation, never changed after (§9 A2) |
| Step of a plan (שלב) | One stage: type, length, optional note | NEW optional `snapshot.steps[]`: `{ key, seconds, writeSeconds?, teacherNote? }`, plain strings and numbers | fixed list and order per kind (A: 9) | lengths and notes editable; list and order not (§9 A3) |
| Rules (כללי המשחק) | Group size, word limit, the goal | `snapshot.settings`: `tableSize` (exists), NEW `proposalMaxWords`, NEW `goalShare` | 1 set per activity | — |
| Example (דוגמה מוכנה) | A ready plan the system offers; read-only | NEW; storage is engineering's choice. Using one **copies** it into a plan of hers | system 0–n, each of one kind | — |
| Game (משחק) | One run of an activity with one class | existing run Statement; copy of the snapshot taken at creation | activity 0–n; class 0–n | not started → running (step n of 9) → paused → ended; archived only when not started or ended (existing rule). "Open to students" stays for today's kind only (§9 A6) |
| Class (כיתה) | School class, or a class of her own (a typed name) | unchanged | — | unchanged |
| Results (תוצאות) | What a finished game produced | part of the game (sibling spec) | 1 per game | absent → computed at step 9 |
| Kind B only: Role (תפקיד), Budget (תקציב) | A role with a need and an amount; the total to divide | NEW optional `snapshot.roles[]`, `snapshot.budget` | 2–n roles, 1 budget | later build |

Relations: plan 1–n activity 1–n game n–1 class. Example –copy→ plan. Plan –duplicate→ plan (no link kept).

### 2.3 Statement tree
Plans, activities, steps, rules and examples are data, not Statements (Tal's binding decision, `join-class-lesson-plan.md`). Only the game is in the tree: `home (group) → game (question) → …`, as today and as detailed in `join-class-needs-game.md` §2. This spec adds no Statement.

### 2.4 Kind decides which field groups the editor shows
One editor, one route. Each kind is a list of parts taken from one set. A new kind adds parts; it adds no screen.

| Part | Today's kind | Kind A needs | Kind B budget (later) |
|---|---|---|---|
| השאלה | question, intro (text, videos) | question, opening videos | as A |
| שני הצדדים | yes | yes, both required | **replaced by התפקידים** |
| השיחה בשולחנות (investigation questions) | yes | — | — |
| כללי המשחק | — | group size, word limit, goal | group size, **total budget replaces word limit**, goal |
| השלבים והזמן | — | 9 steps | its own steps |
| שפה ומראה | yes | language only | language only |

Kind-B field groups (so the structure is proven now): **התפקידים**: "כמה אנשים?" (population, one number) and a list of roles, each with name, what the role needs (one sentence), amount, and the amount per person (computed = amount ÷ population, shown, never typed); one unit for the whole plan (e.g. מיליארד ₪), set once. **התקציב הכולל** in "כללי המשחק": one amount in the same unit, with a computed line "the roles ask for X, the budget is Y". Sides disappear; group size defaults to the number of roles.

## 3. Labels
All keys in the app's own locale files, 7 languages (`apps/join-class/src/lib/locales/**/{he,en,ar,de,es,fa,nl}.ts`, read with `t()`; this app does not use `shared-i18n`). (?) = Hebrew needs a native read.

| Concept | EN label | HE label | i18n key | Route segment | Code type | Synonyms to retire |
|---|---|---|---|---|---|---|
| The games place (home) | Games | משחקים | `teacher.home.title` (value changes from "המשחקים שלי") | `/t` | `TeacherHome` | "המשחקים שלי" as a second name of the same door |
| The planning place | Game planning | תכנון משחק | NEW `teacher.nav.planning` | `/t/plans` | NEW `PlansHome` | "תוכניות" alone, ספרייה |
| Game plan (object) | Game plan | תוכנית משחק | `classPlan.*`, `teacher.new*` (kept) | `plans/:planId` | `ClassPlan` | מערך שיעור, תבנית, "משחק" for a plan, the brief's "plan" for a step list |
| Editing a plan (act, screen) | Plan the game | תכנון המשחק | `plan.title_game`, `teacher.row.plan` (kept) | `games/:gameId` | `PlanScreen` | הכנת המשחק, הגדרות |
| Activity | Activity | פעילות | `game.*` (kept) | `games/:gameId` | `ClassGame` | "משחק" for an activity |
| Game (a run) | Game | משחק | `teacher.lesson.*`, `console.*` (kept) | `/t/:mid` | run Statement, `classLesson` | שיעור, הפעלה, סבב |
| School period | lesson (only in "fits a lesson of 35 to 40 minutes") | שיעור | NEW `plan.steps.fits` | — | — | "שיעור" for a run (brief, simulation) |
| Game kind | Game kind | סוג המשחק | NEW `classPlan.kind_label` | — | `classGameKind` | סוג שיעור, type, מצב |
| Kind: today's | Investigate and vote | חקירה והצבעה (?) | NEW `classPlan.kind.classic` | — | absent | "המשחק הרגיל" |
| Kind A | Needs from the students | צרכים מהתלמידים | `classPlan.kind.needs` (the same words as `needs.kind_name`) | — | `'needs'` | — |
| Kind B | Roles and a budget | תפקידים ותקציב (?) | NEW `classPlan.kind.budget` | — | `'budget'` | — |
| New plan | New game plan | תוכנית משחק חדשה | `teacher.new` (kept) | `/t/plans?new=1` | — | — |
| Creation question | What game are you planning? | איזה משחק מתכננים? | NEW `classPlan.create.lead` | — | — | — |
| Example | Ready-made example | דוגמה מוכנה | NEW `classPlan.example`, `classPlan.examples` | — | NEW `ClassPlanExample` | תבנית, template |
| Duplicate | Duplicate · "{{name}} (copy)" | שכפול · „{{name}} (עותק)” | NEW `classPlan.duplicate`, `classPlan.duplicate_name` | — | — | העתקה (kept only for "שאלות מפעילות אחרת") |
| Ready | Ready | מוכנה | NEW `classPlan.ready` | — | `planReadiness()` | גמור, פעיל |
| Not ready | Missing: {{n}} · To start a game, still missing: | חסר: {{n}} · כדי להתחיל משחק חסר: | NEW `classPlan.missing_count`, `classPlan.missing_lead`; `plan.part.missing` (kept) | — | — | טיוטה / draft (never on screen) |
| Preview | Preview | תצוגה מקדימה | NEW `plan.preview` | `?view=preview` | — | "כך זה ייראה" stays only on the intro text (`plan.intro.preview`); "מסך התלמידים" stays in the game screen |
| Question | The question to solve | השאלה לפתרון | `plan.challenge.title` (kept) | — | `classRole: challenge` | הדילמה (also in `game.title_label` "שם הפעילות (הדילמה)": drop the bracket), האתגר |
| Opening video | Opening video 1 · 2 (optional) | סרטון פתיחה 1 · 2 (לא חובה) | NEW `plan.intro.video_n` | — | `introVideos[0..1]` | — |
| Side text | What Side A says · What Side B says | מה צד א׳ אומר · מה צד ב׳ אומר | `plan.details.claim_a/_b` (kept) | — | `sideClaims` | — |
| Part: rules | Game rules | כללי המשחק | NEW `plan.part.rules` | — | — | הגדרות |
| Group size | Students in a group | תלמידים בקבוצה (?) | NEW `plan.rules.group_size` | — | `settings.tableSize` | "מקומות בשולחן" in this kind (it stays in today's kind) |
| Word limit | Word limit for a proposal | הגבלת מילים להצעה | NEW `plan.rules.max_words` | — | NEW `proposalMaxWords` | not `proposalLimit` (= proposals per student) |
| The class goal | Class goal: the best proposal reaches {{n}}% of the need points | יעד הכיתה: ההצעה הטובה ביותר מגיעה ל־{{n}}% מנקודות הצרכים | NEW `plan.rules.goal` | — | `goalShare` | השער (in this kind; Tal, brief D21), רף |
| Part: steps | Steps and time | השלבים והזמן | NEW `plan.part.steps` | — | `snapshot.steps` | לו״ז, תזמון |
| Step names | (sibling spec §3) | התלמידים נכנסים, פתיחה, בחירת צד, חלוקה לקבוצות, צרכים, בחירת צרכים, הצעת הקבוצה, השוואה, תוצאות | `step.*`, `needs.step.*` (sibling) | — | step keys | — |
| Step length | Step length | אורך השלב | NEW `plan.steps.length` | — | `seconds` | — |
| Speaking time | How long each one speaks | כמה זמן כל אחד מדבר | `plan.speak_time` (kept) | — | `speakSeconds` | — |
| Writing time | Time to write | זמן לכתיבה | NEW `plan.steps.write` | — | `writeSeconds` | — |
| Total | Total: {{time}} | סך הכול: {{time}} | NEW `plan.steps.total` | — | — | — |
| Fit | Fits a lesson of 35 to 40 minutes · {{n}} minutes over 40 · {{n}} minutes under 35 | מתאים לשיעור של 35 עד 40 דקות · {{n}} דקות מעל 40 · {{n}} דקות פחות מ־35 | NEW `plan.steps.fits`, `.long`, `.short` | — | — | — |
| Reset lengths | Back to the suggested times | חזרה לזמנים המוצעים (?) | NEW `plan.steps.reset` | — | — | — |
| Step note | My note for this step (optional) | הערה שלי לשלב (לא חובה) (?) | NEW `plan.steps.note`, `.note_help` | — | `teacherNote` | — |
| Start a game | Game with a class | משחק עם כיתה | `teacher.lesson.new` (kept) | — | `classStartLesson` | התחלה, הפעלה |
| Open results | Results | לתוצאות | NEW `teacher.row.results` | `/t/:mid` | — | "למשחק" on an ended game of kind A |
| All games | All games ({{n}}) | כל המשחקים ({{n}}) | NEW `teacher.home.all_games` | `/t?all=1` | — | — |
| Plan changed since | The plan changed after this game was made · Update from the plan | התוכנית השתנתה אחרי שהמשחק נוצר · עדכון מהתוכנית (?) | NEW `teacher.row.stale`, `teacher.row.refresh` | — | — | — |
| Kind B fields | Role · What it needs · Amount · Unit · Per person · How many people? · Total budget | תפקיד · מה התפקיד צריך · סכום · יחידה · לאדם · כמה אנשים? · התקציב הכולל | NEW `plan.roles.*`, `plan.rules.budget` | — | `roles[]`, `budget` | — |

Naming collisions, each settled to one name:
- **משחק**: on screen always a run with a class. In code `game` / `ClassGame` is the activity (glossary 2026-12-17, not renamed). New code must not add a third meaning: the brief's "game type" is `classGameKind`, a field of the activity.
- **פעילות**: an activity. Shown only when a plan has two or more.
- **שיעור**: only the school period, in the fit line. The brief and the simulation say "שיעור" for the run; no screen may.
- **תוכנית / תכנון**: "תוכנית משחק" is the object, "תכנון משחק" the place and the act. The brief's "a game is a plan: an ordered list of steps" is **the steps of a plan** (`snapshot.steps`), not another plan. Code already has `ClassPlan` (the object) and `lessonPlan` (the step state of a run); no further type is named "plan".
- **מערך שיעור**: retired 2026-12-17; no leftover in the Hebrew files. Stays retired.
- **Part titles carry their number inside the string today** (`'plan.part.sides': '2. שני הצדדים'`). With parts that depend on the kind the number must be added by the screen: the four existing values lose their digit in all 7 locales.

## 4. Hierarchy (per role)

> **Decision, 2026-12-21 (Tal, after using the first build): planning is for planning, playing is in "משחקים".** "Why, when I am in game planning, don't I see the planning screen, and why do I see an option to start playing?" Sections 4 to 7 say the following, and it wins over the boards:
> 1. In "תכנון משחק" a plan's card opens its editor. No page stands between them.
> 2. No game that was opened with a class appears in planning: no rows, no "למשחק", no pause, no results. The number of times a plan was played is a plain fact, not a link.
> 3. Games live only in "משחקים": the home, the class page, and "כל המשחקים" (`/t?all=1`), which lists every one of them, old ones and ones without a class included.
> 4. One bridge: "משחק עם כיתה" at the end of the editor, once the plan is ready. It leads to "משחקים" with the class form open for that plan. It is not on the planning cards.
> 5. `/t/plans/:planId` is a page only for a plan with several activities: a list of activities to edit. An old game with no plan behind it does not appear in planning.

Role: teacher. Home is `/t`. Two doors of equal rank; the second is the new one.
```
0 /t                                משחקים (home)
1    ממשיכים מכאן                    current games → /t/:mid                    (unchanged)
1    [משחק עם כיתה]                  the one start action                       (unchanged; "תוכנית משחק חדשה" leaves this toolbar)
1    משחקים אחרונים                  ended games of the last week → /t/:mid     (unchanged)
1    כל המשחקים (n)                  → /t?all=1: every game, by month; filters: name, state, class
1    כיתות                          cards → /t/classes/:classId                (unchanged)
1    ארכיון (n)                      games and classes only
0 /t/plans                          תכנון משחק                                  NEW
1    [תוכנית משחק חדשה]              → "איזה משחק מתכננים?" (in place, /t/plans?new=1)
1    תוכניות המשחק                   cards → the editor (several activities: → /t/plans/:planId)
1    דוגמאות מוכנות                  rows → the creation step with the example chosen
1    ארכיון (n)                      game plans and activities only
1 /t/plans/:planId/games/:gameId     תכנון המשחק (editor); its end → /t?start=:planId&game=:gameId
1 /t/plans/:planId                  several activities only: a list to edit; one activity → its editor
2    /t/plans/:planId/games/:gameId?view=preview  תצוגה מקדימה (a view of the editor, not a level)
1 /t/:mid                          the game screen; an ended game opens on its results   (exists)
2    /t/:mid/plan                   תכנון המשחק הזה (this game only, before it starts)   (exists)
1 /t/classes/:classId               one class: its games → /t/:mid              (exists)
```
Depth: editor 1 from the planning door (2 for a plan with several activities), game screen 1 from home, 2 through "כל המשחקים" or a class. Nothing is deeper than 2.

One scheme per level: `/t` is organised by **games** (by time, then by class); `/t/plans` by **plans** (hers, then examples). Today's `/t` mixes both; this is the only structural change to it.

## 5. Navigation model
- **Global:** the two doors "משחקים" and "תכנון משחק", shown on `/t` and `/t/plans` with the current one marked. Every deeper teacher screen keeps the existing back bar: home icon (to `/t`) and one level up.
- **Local (plan):** more ("עוד פעולות"), on its card and beside its name in the editor: שינוי שם, פעילות חדשה (classic), העברה לארכיון, מחיקה לצמיתות.
- **Local (editor):** the steps with what is missing on each, the live preview, and a bar with the save state. On the last step of a ready plan the bar has "משחק עם כיתה"; of a plan that lacks something, "ממשיכים לתכנן" to the first missing field; of an archived plan, neither.
- **Contextual:** a game row names its plan; for the owner the name opens the editor. A plan's card says how many times it was played, as plain text. The gaps line links each gap to its field (`?focus=<field>`).
- **Back paths:** editor → `/t/plans` (a plan with several activities: its list); that list → `/t/plans`; game screen → `/t`; class page → `/t`; "כל המשחקים" → `/t` ("רק האחרונים").
- **After actions:** create → the editor of the new plan. "סיום ושמירה" → `/t/plans`. "משחק עם כיתה" at the end of the editor → `/t?start=<planId>&game=<gameId>`, the class form open. "פותחים את המשחק" → the game screen at step 1 with the code. "סיום המשחק" → stays on the results.
- **Deep links and URL shape:** `/t`, `/t?all=1&class=<classId>&state=<state>&q=<text>`, `/t?for=<classId>` (exists), `/t?start=<planId>&game=<gameId>`, `/t/plans`, `/t/plans?new=1`, `/t/plans?new=1&example=<id>`, `/t/plans/:planId`, `/t/plans/:planId/games/:gameId[?view=preview][?focus=<field>]`, `/t/:mid`, `/t/:mid/plan`, `/t/classes/:classId`. `/t/plans` must be declared before `/t/:mid` (as the other `/t/plans/...` routes are).

## 6. Task flows
Taps only; typing is not counted. "Door" = pressing "תכנון משחק" on `/t`.

Role: teacher, task: plan a new kind-A game from nothing (4 taps to the editor, 2 more to a running game)
1. `/t` — door.
2. `/t/plans` — "תוכנית משחק חדשה".
3. "איזה משחק מתכננים?" — choose "צרכים מהתלמידים" (each kind shows one line of what the class does and how long it takes).
4. Name field — "יצירה". The plan and its one activity are written with the kind's suggested step lengths and rules → editor.
5. Editor — fill the five required fields (§7.1). Everything saves as she goes. The state line turns from "חסר: 4" to "מוכנה".
6. Editor bar — "משחק עם כיתה" → start form → "יצירה" → game screen.

Role: teacher, task: start from a ready-made example and change it (4 taps)
1. Door. 2. "תוכנית משחק חדשה" (or an example row, which skips step 3). 3. Choose the example. 4. Name (filled with the example's name) — "יצירה" → editor, state "מוכנה". She changes what she wants. The example itself never changes.

Role: teacher, task: duplicate a plan (3 taps)
1. Door. 2. Plan row or plan page — more → "שכפול". 3. Name („… (עותק)”) — "יצירה" → editor of the copy. Games of the original are not copied.

Role: teacher, task: start a game from a plan for a chosen class (3 taps from home)
1. `/t` — "משחק עם כיतה".
2. "מאיזו תוכנית משחק?" — choose the plan (ready plans first; a plan with gaps is listed with "חסר: n" and choosing it shows the gaps, step 7 below).
3. Start form — the class of last time is already written — "יצירה" → game screen, step 1, code on screen.
From the end of the editor the same form is 1 tap.

Role: teacher, task: reopen a finished game's results (1 to 3 taps)
1. `/t` — its row under "משחקים אחרונים" → "לתוצאות" (1). Older: "כל המשחקים" → class pill → row (3), or "כיתות" → class → row (3). Opening never reopens the game to students (existing rule: no list changes a game's state).

Role: teacher, task: edit a plan that already has games (2 taps to the editor)
1. Door → the plan's card → its editor. The editor says, once, at the top: "שינויים כאן יחולו על משחקים חדשים. משחק שכבר פתחתם לא ישתנה." (`plan.game_note`, exists).
2. What happens to its games: **ended and running games do not change**; their results are read with the needs, rules and lengths they ran with. **A game made earlier and not started yet** also keeps its copy; its row says "התוכנית השתנתה אחרי שהמשחק נוצר" with "עדכון מהתוכנית" (takes a fresh copy; needs a server action, §9 Q6). Without that action the minimum is the line itself, so "I changed it and nothing happened" has a place.

Role: teacher, task: a plan that cannot start yet (0 dead ends)
1. Everywhere the plan appears (card, editor steps, picker, start form) it says "חסר: n".
2. The start form and the editor show "כדי להתחיל משחק חסר:" followed by the gaps by name; each is a link to its field.
3. In "משחקים" a plan with gaps can be chosen, and the start form is then that same list with "ממשיכים לתכנן". At the end of its editor there is no "משחק עם כיתה" yet. `classStartLesson` refuses with the same list, so an old tab cannot start a broken game.
4. A total over 40 minutes is a warning on the plan, never a gap.

## 7. Screen inventory

### 7.1 Kind-A editor: every field, in its group
Required fields are marked ●. They are the gaps of §6.

| Group | Field | Default | Stored |
|---|---|---|---|
| Head (not a part) | ● שם תוכנית המשחק | typed at creation | `ClassPlan.title` (+ activity title) |
| | סוג המשחק (text, not a field) | — | `classGameKind` |
| | State: מוכנה / חסר: n · סך הכול | computed | — |
| 1 השאלה | ● השאלה לפתרון | — | `questions[classRole=challenge]` |
| | ● סרטון פתיחה 1 (link, name) | — | `introVideos[0]` |
| | סרטון פתיחה 2 (לא חובה) | — | `introVideos[1]` |
| 2 שני הצדדים | ● מה צד א׳ אומר | — | `sideClaims.a` |
| | ● מה צד ב׳ אומר | — | `sideClaims.b` |
| | ● השאלה שבוחרים בה צד: first field of the part, always visible, required (Tal, canvas comment 2026-12-21: "כאן צריך להוסיף את השאלה") | — | `settings.sideQuestion` |
| 3 כללי המשחק | תלמידים בקבוצה | 3; a choice of 2 to 10 (Tal, 2026-12-27) | `settings.tableSize` |
| | הגבלת מילים להצעה | 45 | `settings.proposalMaxWords` |
| | יעד הכיתה | 80% | `settings.goalShare` |
| 4 השלבים והזמן | כמה זמן כל אחד מדבר (one setting, used by steps 5 and 7) | דקה | `settings.speakSeconds` |
| | Nine step rows, fixed order. Each row: number, name, length. Opened: אורך השלב, הערה שלי לשלב (לא חובה) | 2:00, 4:00, 1:30, 2:00, 4:40, 2:30, 11:10, 5:00, 5:00 | `steps[i].seconds`, `steps[i].teacherNote` |
| | Steps 5 (צרכים) and 7 (הצעת הקבוצה): length = students in a group × speaking time + 5 s between two turns (computed, shown) + זמן לכתיבה (typed: 1:30, 8:00) | — | `steps[i].writeSeconds` |
| | סך הכול + the fit line; חזרה לזמנים המוצעים | 38 דקות (37:50), fits | computed |
| 5 שפה ומראה (closed) | שפת המשחק | not locked | `defaultLanguage`, `forceLanguage` |

Not in the kind-A editor: introduction text, proposals per student, the look (this kind has one look). The class belongs to the start form, not to the plan.

**Changed 2026-12-27 (Tal):** the number of students is set in planning (step "זמנים") and the start form opens with it, where it can still be changed (T7XB8TnY). Investigation questions are an optional step with a tab of their own: `join-class-discussion-questions.md` (J8tJDiTD). On the last step the gold button is "סיום ושמירה"; "משחק עם כיתה" stands beside it as a regular button (kf2q8rYZ).

### 7.2 Screens
| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| Games (home) | `/t` | get back to a game; start one | no game yet: one line and "משחק עם כיתה"; no plan either: a link to "תכנון משחק" | skeleton | per row: `console.failed` + retry | `/login` | → game screen |
| All games | `/t?all=1` | find any game | "אין משחק שמתאים" + clear filters | skeleton | inline + retry | — | → game screen / results |
| Game planning | `/t/plans` | see her plans and whether each is ready; begin a new one | "עוד אין תוכניות משחק": the kinds and the examples are shown open, as the creation step | skeleton | inline + retry | `/login` | → editor |
| Creation step | `/t/plans?new=1` (in place) | choose a kind or an example, name it | no examples: kinds only | "מכינים…" | "לא הצלחנו ליצור. נסו שוב." (same id on retry) | — | → editor |
| A plan's activities | `/t/plans/:planId` (several activities) | choose the activity to edit; add one | one activity: its editor at once; no plan behind it: `/t` | skeleton | inline + retry | not-your-plan (existing `NotYourLesson`) | → editor |
| Editor | `…/games/:gameId` | fill what the kind needs | each part shows "חסר" or "לא חובה" | skeleton | field keeps its text, "לא נשמר. נסו שוב." | not-your-plan; archived: strip + "החזרה" | "נשמר" + state "מוכנה" |
| Preview | `…/games/:gameId?view=preview` | check the game as the class will meet it: the steps in order, each with its length, her texts and videos in place, what the projected screen and the phone show | a step whose content is missing says "חסר" with a link to the field | skeleton | a video that cannot play says so, with the link | as editor | "משחק עם כיתה" |
| Start form | in place on `/t` (from the picker, or `?start=`) | choose the class | no class of hers: empty field with "למשל ט׳3" | "מכינים…" | existing start failure + retry with the same id | plan not hers: `teacher.copy.not_yours` | → game screen |
| Game screen / results | `/t/:mid` | run the game; when ended, read the results | sibling spec | sibling | sibling | not-your-game | results stay |
| This game's planning | `/t/:mid/plan` | adjust lengths and notes for this run before it starts | — | — | — | not-your-game | started or ended: read-only, with "השינויים כאן רק למשחק הזה" |

### 7.3 What a row shows
- **Plan row** (`/t/plans`, picker): name · kind in words · state (מוכנה / חסר: n) · total time (kinds with steps) · "משחקים: n · אחרון: אתמול" (`teacher.summary.lessons`, exists). The card is one link to the editor, and "עריכה" is its one button; more: שינוי שם, פעילות חדשה, העברה לארכיון, מחיקה לצמיתות. Nothing on it starts or opens a game.
- **Example row:** name · kind · total time · "דוגמה מוכנה". One action: use it.
- **Game row** (home, all games, class page): class first (or the name, for a game with no class) · plan name and extra title · state in words (עוד לא התחיל, שלב 4 מתוך 9, בהפסקה · שלב 5, הסתיים) · date · one primary: "המשך למשחק" (running), "למשחק" (not started), "לתוצאות" (ended, kind A). It says "מתוך: <plan>", a link to the editor, unless that repeats its name; on a class page it never says the class. Pause, start again, archive and delete are its own actions; an old game with no plan also has "תוכנית משחק מהמשחק הזה".
- **Gap line:** the missing fields by their labels, in part order.

## 8. Findability
Sized for 30 plans and 100 past games.
- **Plans (`/t/plans`):** sorted by last activity (edit or game). Search by name above 10 plans (exists: `teacher.home.filter`). Filter pills by kind once she has plans of two kinds, and "מוכנות / חסר" when both exist. Examples are a separate group under her plans, never mixed in.
- **Games (`/t`):** current games first and uncut; then the last week, at most 6. "כל המשחקים (n)" lists everything else newest first, grouped by month, with search by plan or class name, class pills (most recent class first) and state pills (עוד לא התחיל, פעיל, הסתיים). Filters live in the URL, so a filtered list can be bookmarked and survives Back.
- **By class:** `/t/classes/:classId` (exists) answers "what did ט׳2 do".
- **By plan:** the search of "כל המשחקים" finds a plan's games by its name.
- **Picker "מאיזו תוכנית משחק?":** ready plans first, then by last activity; search above 10.
- **Archive:** two disclosures, each on the page of its objects; newest first, name filter above 10 (exists).

## 9. Open questions and assumptions

**Wording and structure changed by Tal's approval of the friendlier boards (2026-12-21, brief D27 to D29). Where the tables above disagree, this list wins:**
- Plan state on screen: "מוכן לשחק" (was "מוכנה") and "נשארו n צעדים" (was "חסר: n"). The gaps are still listed by name where the teacher can act on them. No orange warning style for an unfinished plan.
- The action that begins a plan: "משחק חדש" (was "תוכנית משחק חדשה"). On screen the plan is spoken of as a game the teacher planned ("המשחקים שתכננתי"); the code object stays `ClassPlan`.
- Ready-made examples: "משחקי WizCol" (was "דוגמאות מוכנות"). They come first on the planning page.
- The editor is five steps, one question per screen, with a live phone preview beside it: השאלה, הצדדים (kind B: התפקידים), סרטון, שאלות חקירה (optional, since 2026-12-27), זמנים. The rules (students in a group, word limit, class goal) sit in the last step as defaults that can be left alone. This replaces the five numbered parts of section 7.1; the fields and where they are stored do not change.
- Kind choice heading: "איזה משחק בא לכם?".
- Every planning step has a "סיום ושמירה" button, beside "הקודם" at the bottom of the step. It saves and returns to "תכנון משחק", where the game shows as "מוכן לשחק" or "נשארו n צעדים". Work is still saved as the teacher types; the button is the visible way out (Tal, 2026-12-21).
- Timing step, round steps (5 צרכים, 7 הצעת הקבוצה): the teacher sees and sets two times separately, "זמן דיבור לכל תלמיד" (one setting for both steps, shown with the round total for the group size) and the writing time of that step ("זמן לכתוב את הצורך" / "זמן לכתוב את ההצעה יחד"). The phone preview shows both parts. Tal, 2026-12-21: the teacher must know how much time each student has, and students need time to enter their needs.
- Row actions: "עריכה" (was "תכנון"), "הצצה" (was "תצוגה מקדימה").

**As built (2026-12-21), beyond the list above:**
- `/t`: one gold "משחק עם כיתה"; the banner "ממשיכים מכאן" holds the first running or paused game; other running games and the recent ones are cards. "כל המשחקים (n)" opens `/t?all=1`; its filters are kept in the address.
- A plan's card and its "עריכה" open the editor, at the first missing field when something is missing.
- The start form opens on `/t`, beside the plan it is for. When something is missing, the form is replaced by the list of what is missing, each a link to its step and field.
- Archiving a plan does not hide its games: every game that is not itself archived is listed in "משחקים".
- The list of games holds the 200 games opened most recently (`CLASS_LESSONS_LIMIT`); older ones are not read.
- "כיתה אחרת" opens the typed class; the teacher's own classes are buttons.
- The logo leads to `/t`.
- Not built: "משחקי WizCol", "הצצה", "שכפול".

Settled by Tal on 2026-12-21 after this spec was written (brief D19 to D23): the terms are "משחק" and "תכנון משחק"; kind A says "יעד הכיתה"; a proposal may be up to 45 words; "בלי מכשיר" is ignored for now in kind A.

Assumptions taken (what changes if wrong):
- A1 A plan made here has one activity. If teachers want a needs game and today's game in one plan, "פעילות חדשה" of a plan asks the kind too; nothing else changes.
- A2 The kind cannot be changed after creation. If it must, the fields of the other kind are kept hidden, not deleted.
- A3 The list and order of steps are fixed by the kind; she edits lengths and notes. If steps become removable (for example "no video"), the editor's step rows get a switch and the total follows.
- A4 Required for kind A: name, question, both side texts, video 1. D2 says the game opens with a video; if a game may open with no video, video 1 leaves the list and step 2 is dropped from that plan.
- A5 The fit range 35 to 40 minutes is fixed. If schools differ, add one field "כמה זמן יש לכם?" to part 4 and compare with it.
- A6 A kind-A game is never left "open to students" after class; its states are not started, running, paused, ended.
- A7 Missing/ready is computed from the fields, not stored, and the server uses the same function.
- A8 "השאלה לפתרון" is the brief's "dilemma text". If the side step needs its own sentence, it is the existing "השאלה מעל הבחירה בצד".

Questions for Tal:
- Q1 The home's name becomes "משחקים" (was "המשחקים שלי") so the door and the page share one name. Agreed?
- Q2 "תוכניות המשחק" and the plans' archive leave `/t` for `/t/plans`. A teacher used to the home of 2026-12-17 finds them one tap further.
- Q3 Hebrew for today's kind: "חקירה והצבעה"? It needs a name only because a second kind now stands beside it.
- Q4 The step note is shown in the step popup on the game screen, which is also the projected screen (D16), so the class can read it. Keep it visible, or show it only when the screen is not projected?
- Q5 The video step's length: typed by the teacher (taken here), or read from the videos?
- Q6 "עדכון מהתוכנית" for a not-started game needs a server action. Build it with the first version, or ship the line alone?
- Q7 Should an ended game's row carry one result (the winning group, goal reached or not)? Left out here.
- Q8 Who writes the examples, in which languages, and may a teacher offer her plan as an example? Sharing a plan with another teacher is still out of scope (`join-class-lesson-plan.md` §10).

Conflicts with existing specs and code:
- K1 `join-class-teacher-home.md` §12 puts plans, classes, games and one archive on `/t`. Here plans and their archive move to `/t/plans`, and "תוכנית משחק חדשה" leaves the home toolbar.
- K2 `consoleBack.ts` and the plan page's back bar point to `/t`; the plan page's parent becomes `/t/plans`.
- K3 `join-class-lesson-settings.md` fixes four numbered parts and stores the number inside the i18n value; parts now depend on the kind.
- K4 The same spec keeps "seats per table" and the goal out of the plan ("they depend on the class"), yet `ClassGameSettingsSchema.tableSize` exists. For kind A both are in the plan as defaults; the game screen may still override them for one game.
- K5 `join-class-console-start.md` decision 3 lets a game start with no question and choose it at step 1. Kind A cannot (timers, auto-advance): the plan must be ready first. Today's kind is unchanged.
- K6 `plan.help` says "רק השאלה חובה"; kind A has five required fields. The help line must depend on the kind.
- K7 SETTLED by Tal 2026-12-21 (brief D21): kind A says "יעד הכיתה", so the two measures have two names. Before: "השער" today is a share of agreement; here a share of need points (sibling C9). One word, two measures; the help line under the field carries the difference.
- K8 `proposalLimit` (proposals per student) against the new word limit: named `proposalMaxWords` so the two are never read as one.
- K9 `LessonStepKeySchema` is a picklist inside `LessonPlan` (sibling C6). The plan's steps must be plain strings in the snapshot, and must not be copied into `lessonPlan.steps`.
- K10 `CLASS_GAME_MAX_VIDEOS` is 5 and the opening holds text; kind A shows two video slots and no text (sibling C16).
- K11 `DEFAULT_TABLE_SIZE` is 7; kind A's default is 3 (sibling C12). The value must come from the kind.
- K12 `game.title_label` says "שם הפעילות (הדילמה)": "דילמה" there means the title, in the brief it means the question.
- K13 The glossary in `join-class-teacher-home.md` writes the editor route as `/t/plan/...`; the code has `/t/plans/:planId/games/:gameId`.
- K14 Rows open an ended game with "למשחק" (teacher-home §3); here kind A's ended rows say "לתוצאות". Decide whether today's kind follows.
- K15 The brief says the teacher fills in "class" as part of the plan; in Class the class belongs to the start form (teacher-home §13). Kept there.
- K16 No examples exist in the code today; "דוגמה מוכנה" is a new object with no storage yet.

## 10. Handoff to UX
Fixed by this spec:
- Two doors of equal rank, "משחקים" (`/t`) and "תכנון משחק" (`/t/plans`); what each lists; the routes of §5.
- The object chain plan → activity → game; kind as a property that selects field groups; kind B arrives as the "התפקידים" group and one budget field.
- The kind-A groups, fields, defaults and which are required (§7.1); step order is fixed, lengths and notes are hers.
- Missing/ready in words on every appearance of a plan; "משחק עם כיתה" never a dead control; gaps link to fields.
- Preview is a view of the editor, not a new level. Edits never reach games already made.
- Every label in §3. The teacher is never addressed in a gendered singular (plural, as elsewhere in Class).

Yours to decide (the teacher side uses the light Mulberry look; ask `ui-design-system-architect` for tokens and components):
- How the two doors look on a phone and on a laptop, and where they sit in RTL.
- How the creation step shows kinds beside examples without looking like one flat list.
- The step list: how nine rows show name, length and note on a phone; how a computed length reads differently from a typed one; how lengths are entered (the app uses choice lists for time today).
- How the total and the fit line stay in view while she edits a row, and how "over 40" reads without colour alone.
- How the preview shows the projected screen beside the phone for one step.
- How "חסר: n" looks on a row against "מוכנה", and the gaps list.
- Whether the editor's switch "עריכה / תצוגה מקדימה" and the bar's "משחק עם כיתה" can both be reached with one thumb.
- Design boards asked by Tal: games home, game planning list with the empty state, creation step, kind-A editor (each part closed and open), preview, plan page with gaps, start form, and one kind-B board of "התפקידים" to prove the structure.
