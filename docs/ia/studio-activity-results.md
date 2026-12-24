# Studio: Activity results (תוצאות) and export, IA spec

Status: draft
Date: 2026-12-11
Supersedes: the Results row of `studio-process.md` §7 ("existing SurveyResults: read one survey's results"). That row becomes "read one activity's results, in any app's lens". Everything else in `studio-process.md` stands; its labels are reused here unchanged.
Source: Trello Dplxn64a (Tal). An event is running now in Kfar Vitkin (a Main-app question and an MC survey), and its results cannot be seen in Studio.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Consultant / process manager (org `owner`, `admin`; primary). Often on a phone during a live event | Read where each activity's answers stand right now, rank them the way any app would, and take the data home after the event | Names or ids of who wrote or rated what (Studio shows counts only, as `studio-process.md` §1 says); other organizations' activities |
| Org `viewer` (community side) | Read the results of our process | Export (assumption A3); any control that changes an answer |
| System admin | Same as the manager, in any organization | — |
| Participant | Not a Studio audience | All of Studio |

## 2. Object model
| Object | What it is | Relations | Lifecycle |
|---|---|---|---|
| Activity (existing, `StudioProcessActivityRef`) | The thing in an app that a stage holds | stage 1 — n | its run state: `queued` / `open` / `frozen` / `closed` (unchanged) |
| **Results** (תוצאות) | A read-only view of an activity: for each of its questions, the answers ranked. Not stored; computed live from the Statements | activity 1 — 1 view; covers 1..n questions | live while the activity is open; final once it is closed |
| Question (existing Statement, `question`) | What participants answered. Survey activity: the survey's questions, in survey order (`ref.questionIds`). Statement activity: the statement itself | results 1 — n | — |
| Answer (existing Statement, `option`, `parentId` = question) | One answer with its counters (`evaluation.agreement`, `consensus`, `evaluation.numberOfEvaluators`, `evaluation.averageEvaluation`, `joined[]`, `organizers[]`) | question 1 — n | `hide` makes it leave every lens (it is still in the export) |
| **Lens** (דירוג כמו ב־) | A rule that turns the answers of one question into a ranked list, the way one app shows them. A choice on the view, not an object | results 1 — 1 current lens; 3 values | default = the activity's own tool |
| **Export** (ייצוא) | A file of one question's full data, identical to the Main app's admin export. JSON or CSV, anonymized, every child included (hidden ones flagged), document-body rows and empty themes left out | question 1 — 1 file per export | made on request; nothing stored |

Mapping onto the Statement tree: nothing new is stored. Results read the children of each question (`parentId` = questionId), as `useChildrenOfParents` does today. The export reads them on the server, as `fullExport` does.

**Which activities have results.** `ref.kind === 'survey'` (MC), and `ref.kind === 'statement'` whose tool is `main`, `massConsensus` or `join`. Not `tableAssignment` (registrations, not answers), not `sign` (§9 Q2), not `class` (§9 Q1), not stages outside the apps.

### 2.1 The three lenses: what actually differs (read from code)
| | Freedi (`main`) | Mass Consensus (`massConsensus`) | Join (`join`) |
|---|---|---|---|
| Source | `src/view/pages/statement/components/questionScreen/resultsLogic.ts` (`rankAnswers`, `selectLeadingAnswers`, `scoreLabelKey`) | `apps/mass-consensus/src/lib/firebase/queries.ts` `getAllSolutionsSorted`; `lib/utils/topAgreements.ts` | `apps/join/src/lib/store.ts` (option list: `getSortFn`, filters ~l.325–400) |
| Score | `evaluation.agreement` when it is not 0, else `consensus` (`getConsensusScore`) | `evaluation.agreement ?? consensus` | the question's `statementSettings.defaultSortType`: `accepted` → `consensus`; `averageEvaluation` → `evaluation.averageEvaluation` |
| Which answers count | not hidden; pipeline clusters left out except syntheses; originals stay | not hidden; **originals merged into a live synthesis left out** (the synthesis stands in for them) | not hidden; not `joinStatus: 'failed'`; the facilitator's own answers (`creatorRole: admin`) listed apart; with condensation `clusters-only`, originals inside a cluster left out |
| Order | rated answers by score, then unrated answers by creation time | by score; ties go to more evaluators | `manualOptionOrder` when set, else the sort above. `random` / `newest` are not rankings: the lens falls back to `consensus` and says so |
| Cut-off | the question's `resultsSettings` mark a **leading group** ("Leading now"): top N, above a threshold, or every rated answer | none (the first 100 answers) | answers are filtered **only** when `cutoffBy = aboveThreshold` (threshold `cutoffNumber`) |
| Extra per answer | agreement band (broad / partial / split / opposition), or "Too few ratings so far" below 3 raters (`DEFAULT_MIN_EVALUATORS`) | — | activists and organizers (counts of `joined[]`, `organizers[]`; never names) |

Current Studio (`apps/studio/src/pages/SurveyResults/surveyRanking.ts`) sorts by `consensus` only. It keeps clusters and merged originals, and mixes unrated answers (score 0) in with rated ones. That matches none of the apps, so it is retired. The lenses replace it.

Verdict: three lenses, no merge. Freedi and MC give the **same order** on a question with no syntheses and default results settings. They differ in which rows count (merged originals) and in what is marked and labelled (leading group, bands). When all three orders are the same for a question, the screen says so once (§7) rather than inventing a difference.

### 2.2 Who may export today, and what must change
`fullExport` calls the narrow guard `functions/src/utils/assertStatementAdmin.ts`. It accepts the statement's `creatorId`, or a `statementsSubscribe/{uid}--{statementId}` with `role === 'admin'` on that exact statement. Nothing else: no top-parent subscription, no organization role, no system admin (unlike the broader `functions/src/progress/assertStatementAdmin.ts`). Org-admin subscriptions exist only where something wrote them. That is the top question and organization-owned or linked statements (`materializeOrgAdminOnTopQuestions`), plus statements linked into a stage (`ensureProcessLinkRecords` → `grantedTo`). `childQuestionWrites` (a question created from Studio under the top question) grants none.

| Caller in Studio | Today's `fullExport` |
|---|---|
| Org admin who created the activity in Studio | allowed (creator) |
| Another org owner/admin, activity created in Studio by a colleague | **refused** (subscription only on the top question) |
| Org owner/admin, activity linked into a stage (survey or statement from elsewhere) | allowed (link grant), also for admins added later |
| System admin not subscribed | **refused** |
| Holder of a `creator`-role subscription without `admin` | **refused** |
| Org `viewer` | refused |

Required (implementer): a Studio callable, e.g. `fn_studioActivityExport({ organizationId, processId, activityId, questionId })`. It checks `requireOrgRole(owner, admin)`, which system admins pass. It checks that `activityId` is in the process's `activityIds` and that `questionId` is that ref's `statementId` or one of its `questionIds`. It then runs the **same** builder as `fullExport`: extract `readAllChildren` + filters + `toExportRows` + `meta` into one shared function, so the files cannot drift. The client builds the file with the Main app's `buildExportFile` (`src/utils/exportUtils.ts`), moved to a shared package so that Studio and Main use the one copy. Widening `fullExport` to the broader guard would fix the colleague case in the Main app too, but not the system-admin case. Tal decides whether to do that as well (§9 Q4).

## 3. Labels
Studio keys are the English text, in all seven files `packages/shared-i18n/src/languages/{he,en,ar,de,es,fa,nl}.json`. (?) = Hebrew proposed here.

| Concept | EN label | HE label | i18n key | Route segment | Code type | Synonyms to retire (in Studio) |
|---|---|---|---|---|---|---|
| Results (screen and menu item) | Results | תוצאות | "Results" (exists) | `results/:aId` (kept) | page `ActivityResults` (rename of `SurveyResults`) | "Survey results" / "תוצאות הסקר" as the title |
| Answer | Answer; Answers | תשובה; תשובות | "Answers" (exists), "No answers yet" (NEW) | — | `ResultAnswer` (rename of `ResultOption`) | "suggestions" / "הצעות", "solutions", "options" ("No suggestions yet" leaves Studio) |
| Agreement score | Agreement | הסכמה | "Agreement" (exists), "Agreement {{score}}" (NEW) | — | `score` | "Score {{score}}" / "ציון", "Consensus" / "קונצנזוס" |
| Raters of an answer | {{count}} rated | {{count}} דירגו (?) | "{{count}} rated" (NEW) | — | `ratedCount` (was `evaluators`) | "{{count}} evaluators" / "מעריכים", "Voters" / "מצביעים", the drawer's "Evaluated" / "העריכו" (→ "Rated" / "דירגו", which the stage's key numbers already use) |
| Too few raters | Too few ratings so far | עדיין מעט דירוגים | exists | — | `MIN_RATERS = DEFAULT_MIN_EVALUATORS` (3) | "not enough data" |
| Agreement bands (Freedi lens) | Broad agreement / Partial agreement / Split / Opposition | הסכמה רחבה / הסכמה חלקית / אין הסכמה ברורה / הסכמה נמוכה | exist | — | `scoreLabelKey` | — |
| Leading group (Freedi lens) | Leading now; What was chosen | מובילות כרגע; מה נבחר (?) | "Leading now" exists; "What was chosen": check, add if missing | — | — | "winners", "top" |
| Lens | Rank as in | דירוג כמו ב־ (?) | "Rank as in" (NEW) | `?lens=` | `ResultsLens = Extract<ProcessTool, 'main' \| 'massConsensus' \| 'join'>` | "prompt", "view", "mode", "תצוגה" |
| Lens values | Freedi · Mass Consensus · Join | the same app names, never translated | app names from `getToolPresentation` (not keys) | `main`, `massConsensus`, `join` | `ProcessTool` values | "MC", "Main app", "Deliberation" |
| The default lens marker | As participants see it | כפי שהמשתתפים רואים (?) | "As participants see it" (NEW) | — | — | "original", "native" |
| Activists / organizers (Join lens) | Activists · Organizers | פעילים · מארגנים | exist | — | counts only | "joined", "supporters" |
| Export (action) | Export | ייצוא | "Export" (NEW if missing), "Export JSON", "Export CSV" (exist: ייצוא JSON, ייצוא CSV) | — | `exportQuestion()` | "Download data" / "הורדה" for this concept in Studio (MC's `downloadData` is MC's own key, left alone); "Export Statement Data" / "ייצוא נתוני הצהרה" |
| What the file holds | Every answer and comment, hidden ones included, whatever the lens | כל התשובות וההערות, גם המוסתרות, בלי קשר לדירוג (?) | NEW, same text | — | — | — |
| Export done | Exported {{count}} items | יוצאו {{count}} פריטים (?) | NEW | — | `meta.total` | "Exported {{count}} sub-statements" / "תת-הצהרות" (stays in Main) |

**New keys, all seven files:** "No answers yet", "Agreement {{score}}", "{{count}} rated", "Rank as in", "As participants see it", "Export" (if missing), "Every answer and comment, hidden ones included, whatever the lens", "Exported {{count}} items", "Same order in Freedi, Mass Consensus and Join", "In Join the order is random; ranked here by agreement", "In Join the order is newest first; ranked here by agreement", "{{count}} hidden answers are not ranked", "Participants do not see the results right now", "Nobody has rated yet", "Fewer than 3 people rated each answer: too early to read", "You do not have access to these results", "This activity has no answers to rank", "Could not export. Try again.", "Only the organization's admins can export". **Studio call sites that stop using a key:** "Survey results", "Score {{score}}", "{{count}} evaluators", "No suggestions yet", "Read-only view. Nothing here can change the suggestions." (→ NEW "Read only. Nothing here changes the answers."), "Evaluated" in the activity panel.

## 4. Hierarchy (per role)
Role: consultant / process manager (unchanged tree from `studio-process.md` §4; the Results node widens)
0 תהליכים /orgs/:orgId
1   תהליך …/processes/:processId
2     שלב …/stages/:stageId
3       פעילות (panel) …/stages/:stageId?activity=:aId
3       הרצה …/processes/:processId/run/:aId (Join)
3       תוצאות …/processes/:processId/results/:aId?lens=…&q=… (every activity with answers)

Export is a step on תוצאות, with no level of its own. No process-level results screen in this spec (§9 Q6). Viewer: same tree, read-only, no export. System admin: enters the org workspace as today, then the same tree.

Organization inside תוצאות: questions in the activity's own order (sequence); answers in lens order; in the Freedi lens the leading group comes before the rest; in the Join lens the facilitator's own answers form a separate group.

## 5. Navigation model
- **Global / local**: unchanged (workspace switcher; sidebar תהליכים, אנשים).
- **Entry points to תוצאות (contextual)**: (1) the activity row menu `[⋯]` → "תוצאות", for every activity with answers (`studioHrefsOf` returns `results` for `survey`, and for `statement` with tool `main` / `massConsensus` / `join`; a Join row offers both "הרץ" and "תוצאות"); (2) the activity panel, a "תוצאות" link beside "תצוגת הרצה". No new global item.
- **Inside**: the process head (name, goal, status) stays fixed, as on every depth 1–3 screen. Trail: תהליכים › process › stage › activity label › תוצאות. With several questions, a jump list to each question (§8).
- **Back path**: תוצאות → the stage that holds the activity (existing `useStageIdOfActivity`; the trail crumb and "חזרה לשלב").
- **Deep link and URL shape**: `/orgs/:orgId/processes/:processId/results/:aId?lens=main|massConsensus|join&q=:questionId`. With no `lens` the default applies; `q` scrolls to one question of a survey. Changing the lens replaces the history entry, so the browser's back button still leads to the stage. The legacy `/orgs/:orgId/questions/:qId/results` redirect keeps working.
- No dead ends: every empty or error state carries the back link and, where useful, "פתיחה באפליקציה שלה".

## 6. Task flows
Role: manager, task: check results during the live Kfar Vitkin event, on a phone (4 taps)
1. תהליכים: tap the process
2. תהליך: tap the stage marked "now"
3. שלב: on the Main-app question's row, `[⋯]` → "תוצאות" (2 taps)
4. תוצאות: read the answers in the Freedi lens (the default for a Main question); the list updates live
5. (optional) "דירוג כמו ב־": Mass Consensus or Join (1 tap; URL updates)
6. Back to the stage, then the MC survey's row `[⋯]` → "תוצאות" (3 taps; MC lens by default)
Bookmarking step 4's URL makes it 1 step next time.

Role: manager, task: compare how the apps would rank one question (1 step after reaching it)
1. תוצאות: switch the lens; the line "Same order in Freedi, Mass Consensus and Join" or a different order answers it

Role: manager, task: export after the event (6 steps)
1–3. As above, to תוצאות of the activity
4. In the question's section: "ייצוא"
5. Choose JSON or CSV
6. The file downloads (one question, one file, the Main-app format); "Exported {{count}} items"
A survey with n questions: repeat steps 4–6 per question, or the head's "export every question" (§9 Q7).

## 7. Screen inventory
| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| תוצאות (`ActivityResults`) | …/processes/:processId/results/:aId | Show one activity's answers ranked in a lens, and export them | no answers: "No answers yet" + "פתיחה באפליקציה שלה". Answers but nobody rated: "Nobody has rated yet", answers in creation order. Every answer under 3 raters: "Fewer than 3 people rated each answer: too early to read", ranking still shown, "Too few ratings so far" per answer | head and placeholder rows; numbers arrive per question | "Could not load the results" + retry; activity gone: "Activity not found" + back (existing) | rules refuse the read: "You do not have access to these results" + back to the stage (a separate state from not found) | activity closed: its run state shows Closed and export is the obvious next step; list final |
| Lens switch (step on תוצאות) | `?lens=` | Re-rank every question of the screen by one app's rule | — | instant (no new read) | — | — | all three orders equal: "Same order in Freedi, Mass Consensus and Join". Join with random or newest sort: the fallback line |
| Export (step on a question section) | — | Hand over the Main-app file for one question | — | "Exporting..." (existing key) | "Could not export. Try again." | viewer: not offered. Server refuses: "Only the organization's admins can export" | "Exported {{count}} items" |
| Direct URL to an activity without answers (Tables, Sign, outside) | same route | Say so | "This activity has no answers to rank" + "פתיחה באפליקציה שלה" + back | — | — | — | — |

Always-present lines (not states): "{{count}} hidden answers are not ranked" when hidden answers exist. "Participants do not see the results right now" when the question's `statementSettings.showEvaluation` is off: the manager sees what the room does not. "Read only. Nothing here changes the answers."

Per answer, in every lens: text, agreement, "{{count}} rated". Per lens: the extras of §2.1.

## 8. Findability
- An MC question can hold hundreds of answers. Per question, a text search over answers appears once a question has more than one phone screen of answers (assumption: about 20). The lens is the only sort; no second sort control (a sort beside the lens would be a fourth, unnamed lens).
- More than 3 questions (surveys): a jump list of the questions at the top; `?q=` deep-links one.
- Long lists show the leading part first, with the rest one action away. How much shows first is UX's choice; the Freedi lens's leading group must stay whole.

## 9. Open questions and assumptions
- A1. One results screen per activity; the lens applies to all its questions at once.
- A2. A statement activity has exactly one question (itself). A Join hub with sub-questions would need each child question as a section. If Join activities are hubs, that changes §2.
- A3. Viewer reads results (if the rules allow it, as today) but cannot export.
- A4. The search threshold of about 20 answers.
- Q1. Class lessons: do their proposals rank like Join (the Join lens as default)? Until answered, Class rows get no Results item.
- Q2. Sign: paragraph approvals are not ranked answers. Should a Sign document get a Results item (paragraphs by approval), or keep "פתיחה באפליקציה שלה" to Sign's own report?
- Q3. Should viewers export? (The file is anonymized, but it holds hidden answers.)
- Q4. Also widen the Main app's `fullExport` to the broader guard (`progress/assertStatementAdmin`: top-question subscription, org admin) plus system admin? That would fix the same refusal inside the Main app.
- Q5. Surveys: also offer MC's own survey export (`apps/mass-consensus/app/api/surveys/[id]/export`: demographics, participation), which the Main-app file lacks? Tal asked for the Main-app file only, so it is not in this spec.
- Q6. A process-level export (every activity in one go) and a process-level results summary: wanted later? Neither is specified here.
- Q7. A multi-question survey: one file per question (as specified), one combined file, or a zip?
- Q8. "Draft from results" (Sign drafting from source activities) is not affected by the lens. Should it follow the lens the manager last chose?
- `/events/:eventId` (EventDashboard, personal events) has no results and gets none. It is outside the process tree.

## 10. Handoff to UX (ux-ui-architect)
Fixed by this spec: the entry points (row menu, activity panel), the route and query parameters, the back path to the stage, the three lens values and their rules (§2.1), the default (the activity's own tool), the labels and keys (§3), export per question in the Main-app format, who may export, every state in §7, and counts only (never names).
Yours to decide: how the lens switch looks and where it sits; how "As participants see it" is marked; how the leading group, the bands and the Join extras are shown; how live re-ranking is shown without jumpiness; how much of a long list shows first; where "ייצוא" sits in each question section and how JSON/CSV is chosen; whether a single-activity stage also gets a direct "תוצאות" button on the stage screen.
Implementer notes (not IA): put the three lens rules in one pure module with tests (`resultsLenses.ts`, replacing `surveyRanking.ts`), and preferably in a shared package so the apps and Studio stop drifting. Port MC's `buildSynthMembershipMap` and Join's `manualOrderOf` / condensation rules rather than re-deriving them. Server: §2.2.

## 11. Decisions (orchestrator, 2026-12-11)
- Q1 Class: no Results item yet.
- Q2 Sign: no Results item; keep "open in its app".
- Q3 Viewers: read only, no export.
- Q4: do NOT widen the Main app's `fullExport` in this batch.
- Q5: no MC survey export.
- Q6: no process-level view.
- Q7: one file per question.
- Q8: Draft from results unchanged.
