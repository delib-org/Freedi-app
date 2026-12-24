# Studio: Process (תהליך), a participation process across several apps — IA spec

Status: agreed (2026-12-06; three facts still owed by Tal, §9 Q8)
Date: 2026-12-06
Supersedes: nothing in `docs/ia/`. It replaces Studio's "question → flat list of activities" structure (`OrgQuestions`, `QuestionDashboard`). The Agora workspace of `studio-teacher-approval.md` is untouched; its note that "board" means an organization's question board is retired here (§3).

Sign-in and the first screens (how a process is explained to a newcomer): `studio-first-screen.md`.

Phases, marked on every node and screen: **[P1]** the process map, no automation (fully specified here). **[P2]** "close a stage and continue", help built on sources. **[P3]** save a process as a reusable plan, and the AI planner speaks this vocabulary. P2 and P3 are placed in the structure so P1 does not have to move later; they are not designed in detail.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Consultant / process manager (org `owner` or `admin`; primary) | Plan, follow and lead one community's process from its goal to its end, in one place | Other organizations' processes; anything about a participant beyond what each app's own admin screen already shows (Studio shows counts only) |
| Org admin on the community side (org `admin`, or `viewer` for read-only) | See where our process stands, what each stage taught us, and what comes next | Other communities; as `viewer`: any edit control and the People screen (as today) |
| System admin | Open any organization's processes to help or to check | — |
| Participant (not a Studio audience) | — | Studio as a whole |

Out of scope, noted for later: the sources trace (§2) is the data a participant-facing "where did this come from" line would read. Natural places are the head of a Sign document, the participant home of the process's top statement (today's `HomePreview`), and the closed-survey message in MC (`surveyClosedMessage` already speaks of "the next steps in the process"). Nothing participant-facing is specified here.

## 2. Object model
| Object | What it is | Relations | Lifecycle |
|---|---|---|---|
| Organization (existing) | The community's workspace | 1 — n processes | unchanged |
| **Process** (תהליך) | The top object inside an organization. Has a name, a **goal** (required: one free-text sentence), a status, an ordered list of stages | organization 1 — n; process 1 — n stages | `planning` → `running` (when the manager opens the first stage, or by hand) → `goalReached` or `goalNotReached`. Ends only by the manager's "End the process", never because the last stage closed. An ended process can be reopened to `running`. Archive hides it (existing archive) |
| **Stage** (שלב) | One move in the process: name, purpose (exactly one of six), audience (free text), tool (one), dates (start, end; both optional), state, sources, processing note, what we learned, key numbers | process 1 — n, ordered; stage 0 — n activities; stage 0 — n sources | `planned` → `open` → `closed`; `planned` → `skipped`. Any state can be corrected by hand. Several stages may be open at once |
| **Sources** (מקורות) | Not an object: a list on the stage naming zero or more **earlier** stages of the same process, plus one free processing note | stage n — n earlier stages | editable at any time; kept for good as the trace |
| **Activity** (פעילות) | The actual thing in an app: a survey, a document, a session, a table registration. Studio holds a **reference** to it and an optional short label ("שולחן 3 · חינוך") | stage 1 — 0..n; an activity sits in at most one stage of a process | its own run state, read live from its app: `queued` / `open` / `frozen` / `closed` (unchanged, `event-core`) |
| Outside material | For a stage outside the apps: links and files in place of activities | stage 1 — 0..n | added, removed |
| Plan | The stages that are still `planned`. A view of the process, not a stored object in P1. [P3] a saved, reusable plan is a stored object | — | — |

Rules:
1. **Nothing passes between stages by itself.** Studio shows a source stage's results and may offer help ([P2], the existing "Draft from results"); the manager decides what goes in and in what wording. There is no hand-off object.
2. A source must be earlier in the order and not skipped. If a later reorder or skip breaks that, the stage shows "source no longer valid" (§7); nothing is deleted.
3. A stage has **one purpose** and **one or more tools** (Tal, 2026-12-06, overriding "one tool per stage"; see §9 and §11). Example: "שולחנות עגולים למציאת פתרונות" is registration gathered in Tables and the event itself run in Join. Each activity runs on one tool. A tool may be ticked for planning before it has an activity; a tool with activities in the stage cannot be unticked (remove the activities first).
4. A stage has **one purpose**. Where one activity does two things (Korazim's charters: comment and sign), the stage takes the purpose it exists to deliver (§2.2, §9 Q3). Writing done on the way into a stage (Hazorea's second document) is the processing note, not a second purpose.
5. The plan changes while the process runs: stages are added, reordered, renamed, skipped, and their tool swapped, at any time.
6. A document that goes through several comment rounds is one document per round (assumption A3): each round is its own stage with its own copy, and the later stage lists the earlier one as a source.
7. Stage state belongs to the manager; activity run state belongs to the app. Studio never changes one because of the other. It only says so when they disagree ("the stage is closed and the document is still open").

### 2.1 Mapping onto the Statement tree
The process layer is a thin index beside the tree, the same idea as `fn_linkOrgStatement`: things are **linked, not moved**; no Statement changes its `parentId`.
- **Process** = one thin document over the existing top Statement (today's "top question": a `question` Statement with `parentId: 'top'`, owned by or linked to the organization). The top Statement stays the participant-facing container and keeps its own title; the process adds name, goal, status and the stages. `:processId` in the URL is the top Statement's id, so every existing link keeps working. A new process creates its top Statement exactly as "New question" does today.
- **Stage** = an entry in that document. Not a Statement. (Code name `StudioProcessStage`: `Stage` is taken by the main app's multi-stage model.)
- **Activity** = a reference, one of three kinds: `statement` (an MC, Join or main-app question, a Sign `document` Statement, or a Class lesson, which is a question Statement carrying `statementSettings.lessonPlan`); `survey` (an MC `surveys/{surveyId}`, resolved on the server to the questions it wraps, as the link function already does); `tableAssignment` (a Tables `tableAssignments/{tableAssignmentId}`). A stage outside the apps has no reference.
- Activities created from Studio are still created as children of the top Statement (existing `fn_createOrgStatement`). Linked ones stay wherever they live.
- **Existing top questions, no migration (assumption A1):** a top question with no process document is shown as a process: name = its board title, goal missing (§7), one stage per existing child activity in their current order, each stage's state read from the activity (`queued` → planned, `open`/`frozen` → open, `closed` → closed), purpose not set. A linked board item (an `OrganizationActivity` record, e.g. a whole MC survey) is a process with one stage whose activity is the item itself. The process document is written the first time the manager edits anything.
- An item that is on the board as its own one-stage process and is then linked into a stage of another process leaves the Processes list (it is now inside that process).
- Where the tree cannot hold it: Tables registrations and stages outside the apps are not Statements. That is why a stage holds references and not children.

### 2.2 Worked example: the two reference processes as instances
**Hazorea.** Goal: "יצירת מתווה קליטה מוסכם, והעברתו בקלפי". Status: set by Tal when entered.
| # | Stage | Purpose | Audience | Tool | Activities | Sources | Processing note |
|---|---|---|---|---|---|---|---|
| 1 | גיבוש המתווה | draft | צוות הקליטה | outside the apps | none; the draft as a file or link | — | — |
| 2 | הערות הצוותים | comment | שאר הצוותים | outside the apps | none; the teams' comments as a file | 1 | (how the draft reached the teams) |
| 3 | הערות התושבים | comment | כל התושבים | Sign | 1 document | 2 | המסמך עודכן לפי הערות הצוותים |
| 4 | שולחנות עגולים | converge | תושבים שהוזמנו | Join (later Class) | 1..n sessions | 3 | ההתנגדויות והמחלוקות שעלו בהערות נבחרו כנושאי השולחנות |
| 5 | Sign שני | comment | not stated by Tal (§9 Q8) | Sign | 1 document (a new copy) | 4, 3 | הפתרונות מהשולחנות עובדו ושולבו במסמך משלב 3 |
| 6 | הצבעה בקלפי | decide | חברי הקיבוץ | outside the apps | none; the result as numbers | 5 | — |
Holds without bending: sources that skip a stage (5 ← 3), two sources on one stage, three stages with no app, a tool swap on stage 4. "comment/draft" on stage 5 is purpose `comment` with the drafting in the processing note (rule 4).

**Korazim.** Goal (assumption A6, not Tal's wording): "אמנות מוסכמות בנושאים שהתושבים ביקשו לשפר, חתומות בידי היישוב".
| # | Stage | Purpose | Audience | Tool | Activities | Sources | Processing note |
|---|---|---|---|---|---|---|---|
| 1 | שיפור / שימור | collect | כל התושבים | Mass Consensus | 1 survey | — | — |
| 2 | הרשמה לשולחנות | register | התושבים | Tables | 1 table registration | 1 | נושאי ה"שיפור" המובילים הפכו לנושאי השולחנות |
| 3 | ערב שולחנות עגולים | converge | הנרשמים | Join (later Class) | 1 session per table, each labelled by its topic | 2, 1 | מי יושב איפה לפי ההרשמה; כל שולחן קיבל את הנושא שלו |
| 4 | אמנות | decide | כל הקהילה | Sign | 1 document per table, same labels as stage 3 | 3 | תוצאות כל שולחן נוסחו כאמנה |
Two places where the model is stretched, both held by a small refinement: (a) the per-table link between a session in stage 3 and its charter in stage 4 is carried by the matching activity labels, not by a formal activity-to-activity source (§9 Q4); (b) "comment and sign" is one purpose, `decide` (§9 Q3).

## 3. Labels
One name per concept. Studio strings live in `packages/shared-i18n/src/languages/{he,en,ar,de,es,fa,nl}.json`; Studio keys are the English text. The plain English words "Draft", "Comment", "Open", "Closed" and "Running" are already keys shared with other apps, three of them with other Hebrew (Draft → טיוטה, Comment → תגובה, Running → רץ), so the **enumerated values** below use id-style keys (`process.…`), as MC already does in the same files. (?) marks Hebrew proposed here; Tal accepted all of it on 2026-12-06.

| Concept | EN label | HE label | i18n key (NEW unless noted) | Route segment | Code type | Synonyms to retire |
|---|---|---|---|---|---|---|
| Process | Process; pl. Processes | תהליך; תהליכים | "Process", "Processes" | `processes` | `StudioProcess` | In Studio: "Question(s)" / "שאלה", "שאלות" for the container; "Your questions"; "Main question" / "השאלה המרכזית"; "top question"; "board" / "לוח" ("Name on this board"); "dashboard" / "לוח הבקרה". Wire names `topQuestionId`, `OrganizationActivity` stay |
| Process name | Process name | שם התהליך | "Process name" | — | `name` | "Name on this board" / "שם בלוח הזה" |
| Goal | Goal | מטרת התהליך | "Goal", "What is the goal of this process?" → "מה מטרת התהליך?" | — | `goal` | "description" of the question; "objective", "יעד" |
| Process status | (values) | (values) | `process.status.*` | — | `ProcessStatus` | "Closed questions", "Show/Hide closed questions" |
| · planning | Planning | בתכנון | `process.status.planning` | — | `'planning'` | "Not yet open" for a process |
| · running | Running | פעיל (?) | `process.status.running` | — | `'running'` | "Open" / "Live" for a process |
| · goal reached | Goal reached | המטרה הושגה | `process.status.goalReached` | — | `'goalReached'` | "Closed", "Done" for a process |
| · goal not reached | Goal not reached | המטרה לא הושגה | `process.status.goalNotReached` | — | `'goalNotReached'` | "Failed", "Cancelled" |
| End the process (action) | End the process | סיום התהליך | "End the process" | — | — | "Close", "Archive" (archive stays a different action) |
| Stage | Stage; pl. Stages | שלב; שלבים | "Stage" (exists: שלב), "Stages" | `stages` | `StudioProcessStage` | "activity" for a step of the plan ("{{count}} activities" on the card → "{{count}} stages"); "step", "phase", "round"; `role` |
| Purpose | Purpose | סוג השלב (?) | "Purpose" | — | `purpose: StagePurpose` | `role` in `StudioPlanActivity` (widen, measure, deepen, ratify, write); "מטרה" for this in Hebrew (it is the process goal, so the Hebrew says "kind of stage") |
| · collect | Collect | איסוף | `process.purpose.collect` | — | `'collect'` | GENERATE (playbook), `widen`, `measure` |
| · register | Register | הרשמה | `process.purpose.register` | — | `'register'` | (new; missing from the playbook) |
| · draft | Draft | ניסוח | `process.purpose.draft` | — | `'draft'` | `write`; "טיוטה" stays the name of the text, not of the purpose |
| · comment | Comment | הערות | `process.purpose.comment` | — | `'comment'` | "תגובות", "feedback" |
| · converge | Converge | גיבוש הסכמות (?) | `process.purpose.converge` | — | `'converge'` | `deepen`; "התכנסות" (reads as "a gathering") |
| · decide | Decide | הכרעה | `process.purpose.decide` | — | `'decide'` | `ratify`, "vote" as a purpose |
| Audience | Audience | מוזמנים (?) | "Audience", "Who is invited to this stage?" → "מי מוזמן לשלב?" (?) | — | `audience` (text) | "Participants" / "משתתפים" for this: that word stays for the people who actually took part (the count); "קהל", "target group" |
| Tool | Tool | כלי | "Tool" | — | `tool: ProcessTool` | "engine", "app", "Powered by" / "מופעל על ידי" on stage surfaces |
| · document for comment | Document · Sign | מסמך · Sign | "Document" (exists) | — | `'sign'` | — |
| · crowd survey | Crowd survey · Mass Consensus | סקר המונים · Mass Consensus | "Crowd survey" (exists) | — | `'massConsensus'` | "Crowd Consensus" (registry label, never translated) |
| · live session | Live session · Join / · Class | מפגש חי · Join / · Class | "Live session" (exists) | — | `'join'`, `'class'` | "Live Joining Session" (registry label); "שיעור" for a community session |
| · table registration | Table registration · Tables | הרשמה לשולחנות · Tables | "Table registration" | — | `'tables'` | "חלוקה לשולחנות" (Tables' own name for the same object; §9 Q6) |
| · discussion | Discussion · Freedi | דיון · Freedi | "Discussion" (exists) | — | `'main'` | "Question", "Multi-stage Deliberation", "Compound Question" as tool names |
| · outside the apps | Outside the apps | מחוץ לאפליקציות | "Outside the apps" | — | `'outside'` | "offline", "manual", "אחר" |
| Dates | Dates | תאריכים | "Dates", "From", "Until" | — | `startsAt`, `endsAt` (ms) | "schedule" (stays for timed actions on an activity) |
| Stage state | (values) | (values) | `process.stageState.*` | — | `StageState` | — |
| · planned | Planned | מתוכנן | `process.stageState.planned` | — | `'planned'` | "queued", "Not yet open" for a stage |
| · open | Open | פתוח | `process.stageState.open` | — | `'open'` | "live", "running", "active" for a stage |
| · closed | Closed | סגור | `process.stageState.closed` | — | `'closed'` | "done", "finished" |
| · skipped | Skipped | דילגנו (?) | `process.stageState.skipped` | — | `'skipped'` | "cancelled", "archived" |
| Sources | Sources; "Based on" | מקורות; "מבוסס על" | "Sources", "Based on" | — | `sourceStageIds` | "hand-off", "העברה", "input", "previous stage"; `draftFrom` [P3 folds into sources] |
| Used by (the reverse view) | Used in | שימש את (?) | "Used in" | — | derived | — |
| Processing note | What was done with the material | מה נעשה בחומר בדרך (?) | "What was done with the material" | — | `processingNote` | "transfer", "sync", "import" |
| What we learned | What we learned | מה למדנו | "What we learned" | — | `learned` (text) | "summary", "conclusion", "סיכום" |
| Key numbers | Key numbers | מספרים עיקריים (?) | "Key numbers" | — | `keyNumbers` | "stats", "progress" / "התקדמות" on a stage |
| Activity | Activity; pl. Activities | פעילות; פעילויות | "Activity", "Activities" (exist) | `?activity=`, `run/:aId` (kept) | `StudioProcessActivityRef` | "item", "engine"; `OrganizationActivity` in code is the board link record, not this |
| Activity run state | Not yet open / Open / Frozen / Closed | טרם נפתח / פתוח / מוקפא / סגור | existing keys, unchanged | — | `ActivityRunState` | — |
| Link an existing activity | Link an existing activity | קישור פעילות קיימת | "Link an existing activity" | — | — | "Add existing" / "הוספת שאלה קיימת" |
| Outside material | Link or file | קישור או קובץ | "Link or file" | — | `outsideLinks` | "attachment" |
| Plan | Plan | תוכנית | "Plan" (exists: תוכנית) | `plan` (kept) | `StudioPlan` | "מתווה" as a Studio label: in Hazorea the מתווה is the community's own document (stage 1 is "גיבוש המתווה"), so the word cannot also name Studio's list of stages (§9 Q5) |

**Two state vocabularies, on purpose.** A *stage* says where a move of the plan stands, by the manager's word: planned / open / closed / skipped. An *activity* says what participants can do right now in an app, read live: not yet open / open / frozen / closed (`queued`, `open`, `frozen`, `closed`). "Open" and "closed" mean the same at both levels (people take part now; no longer). The other words exist at one level only: a stage can be *planned* with no activity at all and can be *skipped*; only an activity can be *not yet open* (it exists and is hidden) or *frozen* (paused). A *process* uses neither set: it is planning, running, or its goal was or was not reached. Nobody "closes" a process.

**Keys to add** (all seven files): the plain keys and the 14 `process.*` keys in the table, plus: "New process", "No processes yet", "Could not load the processes.", "Process not found", "Back to processes", "Add stage", "Edit stage", "Remove stage", "No stages yet", "Stage not found", "Back to the process", "Back to the stage", "Ended processes ({{count}})", "{{count}} stages", "Stage {{n}} of {{total}}", "Add a goal", "Skip this stage", "This process already happened", "A source of this stage is no longer valid", "The stage is closed and an activity is still open", "Remove from this stage", "Archive process", "Archive this process?".
**Studio call sites that stop using a key** (the keys stay in the files for other apps): "Questions", "Question", "Your questions", "New question", "Create question", "Edit question", "Archive question", "Archive this question?", "No questions yet", "Could not load the questions.", "Question not found", "Back to questions", "Closed questions", "Show closed questions ({{count}})", "Hide closed questions", "Add existing", "Add an existing question", "or add one you already have", "Name on this board", "That question is already on this board.", "Back to dashboard", "{{count}} activities" (on the card), "Open the question", "Powered by" (on stage surfaces). "Question" stays the word for the text participants answer inside a survey or a discussion ("Question for participants", "Question title (participants see this)").
**Outside `docs/ia`, to change with this spec:** `packages/deliberation-brain/PLAYBOOK.md` §2 gains REGISTER and renames GENERATE to COLLECT; `StudioPlanActivity.role` maps onto `StagePurpose` and `StudioActivityType` (crowdSurvey, liveSession, discussion, document) onto `ProcessTool` [P3].

## 4. Hierarchy (per role)
Role: consultant / process manager (org owner or admin)
0 תהליכים /orgs/:orgId  (home: the organization's processes) [P1]
1   תהליך /orgs/:orgId/processes/:processId  (goal, status, stages in order) [P1]
2     שלב …/processes/:processId/stages/:stageId  (sources, activities or outside material, key numbers, what we learned) [P1]
3       פעילות …/stages/:stageId?activity=:aId  (existing activity panel: state, share, schedule) [P1]
3       הרצה …/processes/:processId/run/:aId  (existing run view) [P1]
3       תוצאות …/processes/:processId/results/:aId  (existing survey results) [P1]
3       סגירת השלב והמשך …/stages/:stageId/close  [P2]
2     תכנון עם AI …/processes/:processId/plan  (existing; vocabulary updated in P3)
1   אנשים /orgs/:orgId/people  (existing)
1   להתחיל עם AI /orgs/:orgId/plan/new  (existing; P3 update)
1   תוכניות שמורות /orgs/:orgId/plans  [P3]

Role: org admin on the community side
Same tree. As `viewer`: read-only, and no "אנשים" (as today).

Role: system admin
0 ניהול מערכת → ארגונים /admin/orgs  (existing)
1   ארגון /admin/orgs/:orgId  (existing) → "open this organization's workspace" switches workspace to /orgs/:orgId, where the consultant tree starts again at depth 0 (existing behaviour: the workspace is read from the URL).

Organization per level: processes by status then recency; stages by their order in the process (a sequence); activities by label, then order. Max depth 3. New process, add or edit stage, link an activity and end the process are steps on their parent screen with no level of their own.

## 5. Navigation model
- **Global**: the AppShell workspace switcher, unchanged (organizations, אישי, כיתות האגורה שלי, ניהול מערכת).
- **Local (org workspace)**: the sidebar item "שאלות" becomes "תהליכים" (`/orgs/:orgId`); "אנשים" unchanged. [P3] adds "תוכניות שמורות".
- **Process head (fixed)**: on every screen at depth 1–3 the head shows the process name, its **goal** and its status. It is also the way back to the process.
- **Trail**: organization › תהליכים › process name › stage name › activity. Every crumb is a link.
- **Contextual**: on a stage, each source is a link to that stage; "שימש את" lists the later stages that name this one as a source (the trace read forward); an activity row opens its panel, its run view, its results, or the app itself in a new tab (admin link), and gives the participant link (existing share). On the process, the open stage(s) and the next planned stage are marked as "now" and "next" (derived from stage states; not objects).
- **Back paths**: stage → its process. Activity panel, run view, results, close-and-continue → the stage that holds the activity. Process → תהליכים. Coming back from another app after creating an activity (`returnTo`) lands on the stage with that activity selected.
- **Deep links and URL shape**: `/orgs/:orgId`, `/orgs/:orgId/processes/:processId`, `…/stages/:stageId`, `…/stages/:stageId?activity=:aId`, `…/run/:aId`, `…/results/:aId`. Legacy: `/orgs/:orgId/questions/:qId` and everything under it redirect to the same path under `processes/:qId` (`?activity=:aId` resolves to the stage holding it; `/results` with no activity id means the process's own top statement, a linked survey), so bookmarks and the links other apps already hold keep working.
- Unchanged and outside this spec: אישי → אירועים (`/personal`, `/events/:eventId`) and the Agora workspace.

## 6. Task flows
Role: consultant, task: see where a process stands and go to what is happening now (2 taps)
1. תהליכים — tap the process
2. תהליך — goal, status, stages; the open stage is marked "now" — tap it
3. שלב — activities with live state and key numbers

Role: consultant, task: enter a process that already happened (Korazim: 2 steps to create, then 2–3 per stage, 1 to end)
1. תהליכים — "תהליך חדש"
2. New process (step) — name, goal, tick "התהליך הזה כבר קרה" (new stages then default to closed) → lands on the empty process
3. תהליך — "הוספת שלב" → paste the link of the survey, document, session or registration as it appears in its app (or pick it from the list). Studio recognises the tool, proposes the stage name and dates from the activity; the manager sets the purpose and the audience → save. A stage with no app: choose "מחוץ לאפליקציות" and add a link or file instead
4. שלב — more activities of the same stage (a session per table, a charter per table): "קישור פעילות קיימת" for each, with a short label
5. שלב — "מבוסס על": tick the earlier stages, write what was done with the material; write "מה למדנו"; numbers from the apps are already there, numbers from outside are typed
6. Repeat 3–5 for each stage, in order (a stage must exist before a later one can name it as a source)
7. תהליך — "סיום התהליך" → המטרה הושגה / המטרה לא הושגה, or leave it running
Korazim: 4 stages, about 13 actions plus one link per table. Hazorea: 6 stages, three of them with no linking.

Role: consultant, task: plan the next stage while the process runs (3 steps, then 2 when its time comes)
1. תהליך — "הוספת שלב"
2. Add stage (step) — name, purpose, audience, tool, dates; state stays "מתוכנן"
3. Same step — "מבוסס על": pick sources, note what will be done with the material → save
Later: 4. שלב — create the activity (existing flow, continues in the app and returns) or link an existing one. 5. שלב — set the stage to "פתוח" (the first opened stage moves a planning process to "פעיל")

Role: consultant, task: record a stage that ran outside the apps (3 steps)
1. שלב — add a link or a file
2. שלב — type the key numbers and "מה למדנו"
3. שלב — set to "סגור"

Role: consultant, task: swap the tool of a planned stage, Join → Class (2 steps)
1. שלב — edit → tool → Class
2. Save. Name, purpose, audience, dates and sources are untouched

Role: consultant, task: close a stage and continue [P2] (not designed here)
1. שלב — "סגירת השלב והמשך" 2. what we learned, numbers pre-filled 3. choose or add the next stage, this one pre-ticked as its source 4. optional help on the material (draft from results; copy the document for the next round); the manager edits and decides 5. the next stage, ready to open

Role: org admin on the community side
- See where our process stands (1 tap): תהליכים → תהליך.
- Read what a stage taught us (2 taps): תהליך → שלב → "מה למדנו" and key numbers.
- See where a text came from (2–3 taps): שלב → "מבוסס על" → the source stage.

Role: system admin
- Open any organization's processes (3 taps): ארגונים → ארגון → its workspace. From there the consultant's flows, with full rights.

## 7. Screen inventory
| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| [P1] תהליכים (replaces `OrgQuestions`) | /orgs/:orgId | Choose a process, or start one | Manager: first-run card with "תהליך חדש" (and "להתחיל עם AI"). Viewer: "processes will appear here" | placeholder cards | "Could not load the processes." + retry | not a member → organization picker | — |
| [P1] New process (step; replaces `NewQuestionModal`) | — | Name the process and its goal | — | — | kept input, retry | viewer: not offered | lands on the process |
| [P1] תהליך (replaces `QuestionDashboard`) | …/processes/:processId | Show the goal, the status and every stage in order; mark now and next | no stages: "הוספת שלב" (and "תכנון עם AI"). Goal missing (legacy): one prompt "מה מטרת התהליך?" above the stages | placeholder head and rows | "Process not found" + back to processes | viewer: read-only; outsider → picker | ended: status shows the outcome and a closing note; stages stay readable; "reopen" for managers |
| [P1] Add / edit stage (step) | — | Say what this move is: name, purpose, audience, tool, dates, sources | no earlier stage: the sources part says "this is the first stage" | activity lookup after a pasted link | link not recognised; no access to the activity (server decides, as today) | viewer: not offered | back on the process, the stage in place |
| [P1] שלב | …/stages/:stageId | Lead and record one move: what it is based on, what runs, what came out | planned, no activity: "create" or "link an existing activity". Outside the apps: "add a link or file". "מה למדנו" empty: a prompt, more prominent once the stage is closed | placeholder; numbers arrive after the rest | "Stage not found" + back to the process; an activity that no longer exists stays listed as "not found" with "remove from this stage"; "a source of this stage is no longer valid" | viewer: read-only | closed: what we learned and key numbers lead; skipped: says so, with the reason if written |
| [P1] Link an existing activity (step; grows from `AddExistingQuestionModal`) | — | Find one existing activity, from any app, and attach it to this stage | "nothing of yours for this tool yet; paste a link" | list wait, lookup wait | not found; already in another stage of this process (offer to move it); not allowed for this organization | viewer: not offered | activity appears in the stage with its numbers |
| [P1] Activity panel (existing `DashboardDrawer`) | …/stages/:stageId?activity=:aId | Run one activity: state, share, timed actions | — | as today | "Activity not found" | viewer: read-only | — |
| [P1] Run view (existing) | …/processes/:processId/run/:aId | Lead a live session from the front | as today | as today | as today | as today | — |
| [P1] Results (existing `SurveyResults`) | …/processes/:processId/results/:aId | Read one survey's results | as today | as today | as today | as today | — |
| [P1] End the process (step) | — | Say whether the goal was reached, with one closing line | — | — | retry | viewer: not offered | process shows the outcome |
| [P2] Close the stage and continue | …/stages/:stageId/close | Turn a finished stage into the start of the next one | no next stage: add one | — | — | viewer: none | next stage ready |
| [P3] תוכניות שמורות | /orgs/:orgId/plans | Start a process from a saved plan | "save a process as a plan" | — | — | viewer: read-only | — |
| [P3] Plan with AI (existing, updated) | /orgs/:orgId/plan/new, …/processes/:processId/plan | Draft the stages with the AI planner | as today | as today | as today | as today | built process |

Mismatch states that have a place on the stage screen: stage closed while an activity is open; stage open while all its activities are closed; stage planned while an activity is already open. Each is one line with the fitting action beside it; none blocks.

## 8. Findability
- **Processes**: two groups, in this order: in planning or running (most recently active first), then "תהליכים שהסתיימו ({{count}})", collapsed. Search by name once an organization has more than about eight. Each card says: name, goal, status, "stage n of total", the stage that is open now.
- **Stages**: always the full ordered list, never paginated, never hidden by state (a process has roughly 4–12). Skipped and closed stages stay in place so the story reads in order. A stage is found by its number and name.
- **Activities in a stage**: sorted by label, then by order. A table evening can hold 10–20 sessions: above about eight, a filter by run state and a search by label.
- **Link an existing activity**: the list is limited to the stage's tool and to what the manager administers; one box takes a search word, an id, or a pasted link from any of the apps (existing `parseQuestionRef`, extended to Tables and Class links). With no tool chosen yet, the pasted link sets it.
- **Sources**: chosen from the earlier stages of the same process, listed by number and name. No search needed.
- **Trace**: backwards by "מבוסס על" on each stage, forwards by "שימש את". No separate trace screen in P1.

## 9. Open questions and assumptions
**Decided 2026-12-06.** Tal read the questions below and answered "מקבל את ההמלצות". So:
- A1–A5 are confirmed. A7–A10 stand as written.
- Q1 yes: "תהליך" everywhere in Studio, side menu included.
- Q2: every Hebrew label proposed in §3 stands.
- Q3: one purpose per stage.
- Q4: the shared activity label is enough; no activity-to-activity source.
- Q5: "תוכנית", not "מתווה".
- Q6: Studio says "הרשמה לשולחנות". No recommendation was put to Tal on renaming inside Tables and Class, so those apps keep their own words for now; aligning them is a separate decision.
- Q7: one processing note per stage (the spec's default; no per-source lines).
- Q9 yes: an item linked into a stage of a bigger process leaves the Processes list.
- **Several tools per stage (2026-12-06, overrides "one tool per stage" in §2 rule 3 and §10).** One purpose per stage stays. The manager ticks the tools in the add / edit step (any number, may be for planning). Linking an activity of a tool the stage lacks adds that tool by itself, in the same write. Removing the last activity of a tool keeps the tool until the manager unticks it. Unticking a tool that still has activities is refused. "Outside the apps" can be combined with the others. Stored as `tools` (with the old `tool` kept as `tools[0]` for older readers; a stage written before this has only `tool`).
- Q10 yes: several stages may be open at once.
- **Still open, Q8 and A6** (facts only Tal has; they do not block design, they are needed when the two processes are entered): Korazim's goal in his words; who saw Hazorea's second Sign; whether Hazorea's goal was reached.

The assumptions and questions as they were put, kept for the record:
- **A1.** "Process" replaces "question" as the label everywhere in Studio. Existing top questions appear as a process with one stage per existing activity, with no migration. *If wrong:* §3 keeps "question" for the container and §2.1 needs a migration plan.
- **A2.** Audience in P1 is a label ("מוזמנים") plus the participant link of the stage's activities (existing share). Real restriction (only the absorption team sees the draft) comes later. *If wrong:* audience becomes an object with members and §1 "must never see" changes for every stage.
- **A3.** A document that goes through several comment rounds is a copy per round, so each audience's comments are kept apart. *If wrong:* one activity may sit in two stages and rule "an activity sits in at most one stage" falls.
- **A4.** Stages outside the apps are supported: a place for a link or file, typed numbers, and the conclusion.
- **A5.** Build order: P1 the process map with no automation; P2 "close a stage and continue" on top of sources; P3 save a process as a reusable plan and update the AI planner.
- **A6.** Korazim's goal is my wording, not Tal's: "אמנות מוסכמות בנושאים שהתושבים ביקשו לשפר, חתומות בידי היישוב".
- **A7.** Sources point only to stages of the same process. *If wrong* (one survey feeds two processes): a source needs a process id too.
- **A8.** The community-side org admin has the same rights as the consultant when `admin` and reads everything when `viewer`; nothing inside a process is hidden from a viewer in P1.
- **A9.** In P1, Tables registrations and Class lessons are linked only; they are created in their own apps. Creating them from Studio is P2.
- **A10.** Key numbers come from what each app already counts. Available today: questions and surveys (entered, suggested, rated; `questionProgress`, `fn_studioSurveyStats`). To be confirmed by engineering: Sign (comments, signatures), Tables (registered, tables; Studio cannot read `tableAssignments` from the client), Class (students, tables). Until then those stages take typed numbers, like an outside stage.

Open questions for Tal:
- **Q1.** Is "תהליך" the word on every Studio screen in place of "שאלה", including the side menu ("תהליכים")?
- **Q2.** The Hebrew I proposed and you have not seen: "מוזמנים" for the audience (so that "משתתפים" stays the count of who actually came; the other candidate is "קהל"), "סוג השלב" for the purpose (because "מטרה" is the process goal), "גיבוש הסכמות" for converge, "דילגנו" for a skipped stage, "פעיל" for a running process, "מה נעשה בחומר בדרך" for the processing note. Which do you want changed?
- **Q3.** A stage has one purpose. Korazim's "אמנות" is both comment and sign: I filed it as "הכרעה". Hazorea's second Sign is "comment/draft": I filed it as "הערות", with the drafting written in the processing note. Is one purpose per stage right, or do you want two allowed?
- **Q4.** In Korazim each table's charter comes from that table's session. I keep that link by giving both the same short label ("שולחן 3 · חינוך"). Is that enough, or should a single activity be able to name a single activity as its source?
- **Q5.** You call the plan "מתווה". In Hazorea the מתווה is the community's own document. I used "תוכנית" for Studio's list of planned stages (Studio already says "תוכנית" and "תכנון עם AI"). Agree?
- **Q6.** Tables calls its object "חלוקה לשולחנות", Class calls the same thing "הרשמה". Studio would say "הרשמה לשולחנות". Should the three be aligned to one name now?
- **Q7.** One processing note per stage, or one line per source ("from stage 3 we took the objections; from stage 4 the solutions")?
- **Q8.** What is Korazim's goal in your words? And did Hazorea's process reach its goal, or is it still running? Who was Hazorea's second Sign (stage 5) shown to before the vote: all residents again, or only the team?
- **Q9.** A process already on the board as a single survey (linked earlier) that you now link into a stage of a bigger process: I remove it from the processes list, since it is now inside that process. Agree?
- **Q10.** May two stages be open at the same time (two rooms on different evenings, or a registration that stays open during the first sessions)? I assumed yes.

## 10. Handoff to UX
Fixed by this spec:
- The objects and their relations (§2), including: no hand-off object; sources name earlier stages and carry one note; one purpose per stage and one or more tools (§9, 2026-12-06); an activity is a reference.
- Every label in §3 and the rule of two state vocabularies; "question" no longer names the container.
- The tree and depth in §4; routes and legacy redirects in §5; a stage has its own address and its own way back.
- The process head (name, goal, status) is present on every screen inside a process.
- One primary job per screen as written in §7, and every state listed there has a place.
- A stage is understandable without knowing any app name (name, purpose, audience, dates say it all); the tool is still always visible on the stage.
- New process asks for two things only: name and goal.
- P2 and P3 nodes exist in the structure and are not to be designed or built in P1.

Yours to decide (ux-ui-architect, then ui-design-system-architect):
- How the ordered stages are shown on the process screen (the sequence, "now" and "next", how sources are hinted between stages) on a phone and on a wide screen, RTL first.
- Whether a stage opens as a full screen or beside the stages on a wide screen; on a phone it is a full screen.
- How the goal stays visible in the process head without filling the screen; what collapses on a phone.
- How purpose and tool appear on a stage row with little text (Tal dislikes screens with much text and unclear buttons): which of the stage's facts are words, which are icons with a popup.
- The single primary action per stage state (planned, open, closed, skipped) and where the secondary ones go.
- The add-stage step: one screen or two; how "paste a link" and "choose a tool" share it.
- How key numbers are laid out for one activity versus twenty, and how typed numbers differ from live ones.
- How the three mismatch lines (§7) appear without alarming.
- The confirmation pattern for "סיום התהליך", "דילגנו" and removing a stage.
- How ended processes and skipped stages look when read months later by a community admin.

For engineering (not UX): the process document and its rules; a link function for Tables and Class references on the model of `fn_linkOrgStatement` (the server decides whether the organization may have the activity); server reads for Tables and Sign numbers (A10); `ActivityType` and `ACTIVITY_REGISTRY` gain Tables, Class and outside, or `ProcessTool` stands beside them. Run privacy-guardian before any audience restriction (A2) is built.

## 11. Additions adopted from the UX design (2026-12-06)
The UX design (`docs/design/studio-process-ux.md` §9) found gaps in this spec. Tal said to go with what seems right, so they are closed here; each is open to his correction when he reviews. Where this section and an earlier one disagree, this section wins.

**Several tools per stage (2026-12-06, Tal).** Wins over every "the stage's tool" below. The add / edit step shows the tools as ticks (a group of checkboxes, not a radio group). A pasted link ticks its tool and it cannot be unticked while that link or an activity of that tool is in the stage. The host of a pasted link decides its tool (join.wizcol.com is Join even for an older session with no Join marker); the main app's links are read from the statement. The stage shows every tool's icon ("Tables · Join"); live numbers keep the icon of their own activity. "Add an activity" asks which tool when the stage has several that can be created. Outside material shows when "outside" is one of the tools. Links of different tools in one paste are fine; only a refused link (not found, not in the organization, not the teacher, not the host) stops the whole paste.

**Fields added to §2**
- Process: `closingNote` (one line, written in "End the process"), `alreadyHappened` (boolean, set by the tick in New process; while true, new stages default to `closed`, the previous stage is ticked as a source, and saving a stage lands on that stage).
- Stage: `skipReason` (one optional line).
- Key number: `{ value: number, caption: string, source: 'typed' | 'live' }`. A live number also names the activity or tool it is read from. Four show in a row; a stage stores up to eight typed numbers.

**Labels added to §3** (EN key → HE)
| Concept | EN | HE |
|---|---|---|
| The open stage on the path | Now | עכשיו |
| The first planned stage | Next (exists) | הבא |
| Open a stage (action) | Open the stage | פתיחת השלב |
| Close a stage (action) | Close the stage | סגירת השלב |
| Skip reason | Why was it skipped? | למה דילגנו? |
| Closing note | Closing note | הערת סיום |
| Stage name field | Stage name | שם השלב |
| Activity label field | Label | תווית |
| Dates | From / Until | מ / עד |
| Add a typed number | Add a number | הוספת מספר |
| Typed number mark | Typed by hand | הוקלד ביד |
| Live number mark | Updates from {{tool}} | מתעדכן מ-{{tool}} |
| Mismatch 2 | The stage is open and all its activities are closed | השלב פתוח וכל הפעילויות בו סגורות |
| Mismatch 3 | The stage is planned and an activity is already open | השלב מתוכנן ופעילות כבר פתוחה |
| First stage, no sources | This is the first stage | זה השלב הראשון |
| Move an activity here | Move to this stage | העברה לשלב הזה |
Hebrew for the remaining "Keys to add" of §3: עריכת שלב, הסרת שלב, דילוג על השלב, הסרה מהשלב, הוספת מטרה, חזרה לתהליך, חזרה לתהליכים, העברת התהליך לארכיון, "{{count}} שלבים", "שלב {{n}} מתוך {{total}}". Lines still to be worded at build time, in all seven languages: the remove-stage question, link not recognised, links of mixed tools, nothing of yours for this tool.

**Rules changed or added**
1. **Several links at once.** "Link an existing activity" and the add-stage box take many links in one paste; all must be of the stage's tool, otherwise none is added and the odd one is named. (§7 said "one".)
2. **The previous stage is ticked in advance under "מבוסס על"** when a stage is added. It is a visible default the manager can clear, and it records only "based on"; no material moves (§2 rule 1 stands).
3. **After saving a stage in an already-happened process the manager lands on that stage**, not back on the process. Otherwise as §7.
4. **"Stage n of total" on a process card** counts the first open stage; with none open it says only "{{count}} stages".
5. **A legacy stage has no purpose**: its row shows none, and the stage offers "סוג השלב" as a button.
6. **Share and Send update** live in the process head's menu. The participant preview (`HomePreview`) is not part of P1.

**Left for the build to raise with Tal:** Studio's secondary button is a bordered pill and its motion tokens are shorter than Tal's `ui-polish` rules ask (flat tinted pill; 0.32s menu, 0.42s panel). Changing them touches every Studio screen, so it is a separate task, not part of P1's screens.

**Corrections from reading the code for the work plan (`plans/studio-process-plan.md`)**
- **A10, Tables.** Studio can read a registration's title, status and "registered" count from the client (`tableAssignments` and `tableAssignmentCounters` allow `get` to any signed-in user). So "registered" is a live number in P1; only the number of tables is typed.
- **§2.1, the process document.** Its id is `{organizationId}--{processId}`, not the top Statement's id alone, because a linked item can sit on several organizations' boards. `:processId` in the URL is still the top Statement's id.
- **§2.1, Sign documents.** A Sign document can also be an `option` or `agreement` Statement with `isDocument`, not only a `document` Statement. All three can be linked.
- **Class lessons** are linked by reference only: the person linking must already be the lesson's teacher, and other org admins get no rights in the lesson (pupils' work; a privacy review comes before any wider grant).
