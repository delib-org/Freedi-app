# Studio: Process (תהליך), phase 1 — implementation plan

Status: approved direction, nothing built. Written 2026-12-06. To be executed in a new Claude Code session with the `parallel-work` skill, branches off `dev`.

> **Contracts.** IA: `docs/ia/studio-process.md` (agreed 2026-12-06; §9 = Tal's decisions, §11 = additions that override earlier sections). UX: `docs/design/studio-process-ux.md` (screens, states, component list in §8). Where this plan and those two disagree, the documents win; fix the plan.
> **Batches.** Four, in order: A → B → C → D. Every lane in a batch needs the previous batch merged into `dev`.
> **No deploy is run by this plan.** It ends with the command list for Tal to approve.
> **Code was read at commit d31630dd7** (dev of 2026-11-29). `dev` has moved since; line numbers below are hints, re-check them. File lists re-checked against dev 4b3e6f032 on 2026-12-06; corrections are marked in place.

## For the orchestrator (parallel-work)

Tasks, already sized and grouped; the triage agent only needs to confirm the file lists against today's `dev`.

| Task | Title | Size | Lane · branch | Batch | Agent |
|---|---|---|---|---|---|
| t1 | Types, pure logic, tool registry | M | A · `feat/studio-process-types` | A | `general-purpose` |
| t2 | Callables, rules, backend e2e | L | B1 · `feat/studio-process-server` | B | `backend-security-engineer` |
| t3 | Client base: data, routes, redirects, shared atoms, i18n | L | B2 · `feat/studio-process-client-base` | B | `react-firebase-engineer` |
| t4 | Processes and Process screens, steps | L | C1 · `feat/studio-process-screens` | C | `react-firebase-engineer` |
| t5 | Stage screen, link step, numbers, outside material | L | C2 · `feat/studio-process-stage` | C | `react-firebase-engineer` |
| t6 | Wide layout, verification, stand-ins, sweep | M | D · `feat/studio-process-verify` | D | `general-purpose` |
| t7 | (optional, ask Tal) Studio buttons and motion to `ui-polish` | S | E · `feat/studio-polish-tokens` | after D | `scss-architect` |

- B1 ∥ B2 and C1 ∥ C2 run in parallel. A reviewer (`qa-code-auditor`) on every L lane. One commit per task.
- **No IA agent is needed**: the IA spec and the UX design exist and are agreed. Paste their paths into each brief.
- **Step 3 (confirm understanding) is short.** Tal already decided the model. Ask only: (1) run t7 or not; (2) may the file-upload commit of t5 be held back if the lane runs long.
- Every UI lane follows the `ui-polish` and `clean-code` skills and CLAUDE.md (SCSS-first BEM, tokens only, `useTranslation`, no `any`, `logError`, tests).

## Context

Studio today is "top question → flat list of activities" (`OrgQuestions`, `QuestionDashboard`). Phase 1 replaces it with the process map and no automation:
- a **process**: name, required goal, status;
- ordered **stages**: purpose, audience, tool, dates, state, sources and processing note, what we learned, key numbers;
- **activities** linked by reference: a statement, an MC survey, a Tables `tableAssignment`, a Class lesson, or nothing for "outside the apps".

Existing top questions appear as processes with no migration, and old routes redirect.

**Acceptance (Tal):** the two real processes, Hazorea and Korazim (IA §2.2), can be entered by linking existing surveys, documents, sessions and registrations. The plan proves it on the emulator with seeded stand-ins (lane D). Entering the real ones is Tal's manual step after deploy.

**Verified in the code:**
- All organization collections are `allow write: if false` (`firestore.rules`, organizations block); writes go through callables in `functions/src/organizations/`.
- `fn_linkOrgStatement` writes `organizationActivities/{org}--{statementId}` and grants every org admin an admin subscription (`linkActivityWrites`). `grantedTo` is what unlink demotes.
- `loadLinkableStatement` (`orgActivities.ts`) accepts **only `StatementType.question`**. Sign signs `question`, `option`, `document` and `agreement` statements (`apps/sign/src/lib/firebase/queries.ts`), so real Sign documents cannot be linked today. **[finding]**
- `fn_studioSurveyStats` authorizes a survey through `organizationActivities.surveyId`. A survey linked into a stage therefore needs a link record.
- Tables: host authority is `hostUid` only (`functions/src/tableAssignment/tablesAccess.ts` `assertHost`); there are no co-admins.
- Tables reads: `tableAssignments/{id}` and `tableAssignmentCounters/{id}` are `allow get: if request.auth != null`. Studio **can** read a registration's title, status and `registered` count by id (IA A10 is corrected for this).
- Class: a lesson is a question Statement with `statementSettings.lessonPlan` (`isClassLesson`). Its admin is the creator or an admin subscription (`functions/src/classroom/classroomAccess.ts` `isWorkspaceAdmin`).
- App URLs: Tables `/host/sessions/:id` and `/sessions/:id` (`apps/tables/src/paths.ts`); Class `/t/:mid`, `/t/:mid/plan`, `/m/:mid` (`apps/join-class/src/index.ts`). Bases `https://tables.wizcol.com`, `https://class.wizcol.com`.
- `fn_createOrgStatement` → `loadOrgTopQuestion` refuses a parent that is not an org-owned top. Activities cannot be created under a linked item.
- `functions` does not depend on `@freedi/event-core`. Logic shared by client and server must live in `shared-types`.
- `apps/studio/scripts/e2e-backend.mjs` hardcodes ports 9799/8281/5201 of a `firebase.altports2.json` that is not in the repo. **[finding]**
- MC's `returnTo` guard checks the host only (`apps/mass-consensus/src/components/admin/SurveyForm.tsx`), so new Studio paths pass.
- `tests/rules/helpers.mjs` reads `FIRESTORE_EMULATOR_PORT`; `functions/src/organizations/__tests__/fakeFirestore.ts` supports `runTransaction`.
- Solo emulator suite (`firebase.solo.json`, `env/ports.solo.sh`): auth 9119, firestore 8101, functions 5021, storage 9219.

---

## 1. Data model (lane A)

New files in `packages/shared-types/src/models/studio/`, exported through `studio/index.ts`:
- `StudioProcess.ts` — valibot schemas and types.
- `studioProcessLogic.ts` — pure helpers.
- `studioProcessCallables.ts` — request and response types, as Tables does in `tableAssignmentCallables.ts`.

Add `Collections.studioProcesses = 'studioProcesses'` in `collections/collectionsModel.ts`.

**Document** `studioProcesses/{organizationId}--{processId}` (`getStudioProcessDocId`). `processId` is the top Statement id and stays the URL param. The organization is in the id because a linked item can sit on several organizations' boards; a document keyed by the statement id alone would be shared between tenants.

```ts
ProcessTool   = 'sign' | 'massConsensus' | 'join' | 'class' | 'tables' | 'main' | 'outside'
StagePurpose  = 'collect' | 'register' | 'draft' | 'comment' | 'converge' | 'decide'
StageState    = 'planned' | 'open' | 'closed' | 'skipped'
ProcessStatus = 'planning' | 'running' | 'goalReached' | 'goalNotReached'

StudioProcessActivityRef (valibot variant on `kind`), common: activityId, label?, title, addedBy, addedAt
  | { kind: 'statement', statementId }                       // MC/Join/main question, Sign document, Class lesson
  | { kind: 'survey', surveyId, statementId, questionIds[] } // statementId = the head question
  | { kind: 'tableAssignment', tableAssignmentId }
// activityId = the id used in URLs (?activity=, run/:aId, results/:aId):
// statementId | the survey's head statementId | tableAssignmentId. Unique inside a process.

StudioProcessStage { stageId, name, purpose?, audience?, tool, startsAt?, endsAt?, state,
  sourceStageIds[], processingNote?, learned?, skipReason?,
  keyNumbers[{ id, caption, value }],          // typed numbers only; live numbers are never stored
  activities[StudioProcessActivityRef],
  outsideLinks[{ id, kind: 'link' | 'file', label, url, storagePath?, addedBy, addedAt }] }

StudioProcess { processDocId, organizationId, processId, name, goal?, status, closingNote?, endedAt?,
  alreadyHappened?, stages[], activityIds[] /* flat, server-kept */, detachedActivityIds?[],
  archived?, createdBy, createdAt, lastUpdate, version }
```

- `purpose` and `goal` are optional in the schema because legacy processes have neither. The create callable requires `goal`.
- A key number shown on screen is `{ value, caption, source: 'typed' | 'live' }` (IA §11). Only typed ones are stored; `source` is set when the view model is built.
- **Stage ids:** new stages get a client-minted id, `^[A-Za-z0-9_-]{6,40}$` (optimistic UI, idempotent retry). A stage derived from an existing activity is `s_{activityId}` (`legacyStageId`), so its URL survives materialization.
- **Limits** (constants in `StudioProcess.ts`):

| What | Limit |
|---|---|
| Stages per process | 30 |
| Activities per stage / per process | 40 / 300 |
| Sources per stage | 10 |
| Typed key numbers per stage | 8 |
| Outside links per stage | 20 |
| Name, label, caption | 140 chars |
| Goal | 500 |
| Audience | 200 |
| Processing note, skip reason, closing note | 2000 / 300 / 300 |
| What we learned | 3000 |
| Serialized document | server refuses above 700 kB |

- **`OrganizationActivitySchema`** gains `viaProcess: optional(boolean())`: the record was made by a stage link, not as a board card.

**Tool registry: `ProcessTool` stands beside `ActivityType`; `ActivityType` is not changed.** `ACTIVITY_REGISTRY` is an exhaustive `Record` switched on in the main app, Studio and event-core; new members would force edits in apps this work does not touch.

Add `PROCESS_TOOL_REGISTRY: Record<ProcessTool, { tool, labelKey, appName, refKinds }>`:

| Tool | refKinds |
|---|---|
| sign, join, class, main | `statement` |
| massConsensus | `statement`, `survey` |
| tables | `tableAssignment` |
| outside | none |

Add `toolOfStatement(statement)`, checked in this order: `isClassLesson` → `class`; `isDocument` or `StatementType.document` → `sign`; `getActivityType` join → `join`; massConsensus → `massConsensus`; anything else → `main`.

**Run state moves to shared-types.** New `packages/shared-types/src/models/event/activityRunState.ts` holds `ActivityRunState`, `getSignDocumentSettings` and `toDocumentRunState`, moved from `packages/event-core/src/deriveActivities.ts`, plus `statementRunState(statement)`, which does not exist by that name today and is extracted from the run-state logic inside `deriveActivities` (correction 2026-12-06). event-core imports and re-exports the same names, so no consumer changes.

**One derivation, used by client and server:** `reconcileProcess(stored | null, { top, children, link })` in `studioProcessLogic.ts`. "The process you see" is the stored stages plus one derived stage per child activity of the top that no stage references and that is not in `detachedActivityIds`.

With `stored = null` this is the legacy case (IA §2.1):
- name = board title; no goal;
- one stage per child in `order`, state from run state (`queued` → planned, `open`/`frozen` → open, `closed` → closed), tool from `toolOfStatement`, no purpose;
- a linked board item gives one stage whose activity is the item itself (`survey` kind when the link has `surveyId`);
- status is `running` if any stage is open or closed, else `planning`. Never derived as ended.

Other pure helpers: `invalidSourceIds(process, stageId)` (a source that is later, skipped or missing) and `absorbedActivityIds(processes)`.

**Legacy choice: the client derives for display; the server materializes on the first write, with the same function.** Every write callable runs `reconcileProcess` inside its transaction before applying the patch. This also folds in children the AI planner or an interrupted create left outside any stage. The server never trusts stages sent by the client.

**Reads.** One listener per org: `where('organizationId', '==', orgId)` on `studioProcesses`, the same pattern as `scheduledActions`. No `get` by id: a missing document is a failed read under a `resource.data` rule (see the comment on `useOrgActivity`). Single-field query, so **no index change**.

**Rules** (`firestore.rules`, next to `organizationActivities`):
```
match /studioProcesses/{docId} {
  allow get:  if resource != null && (isOrgMember(resource.data.organizationId) || isSystemAdminUser());
  allow list: if request.auth != null && (isOrgMember(resource.data.organizationId) || isSystemAdminUser());
  allow write: if false;
}
```
`storage.rules`, for outside files, path `studioProcesses/{organizationId}/{processId}/{fileName}`: read for an org member (`firestore.exists` on the member doc); create and delete for org owner or admin; under 20 MB.

**Writes: callables only.** Rules cannot validate an array of stage maps; the invariants need the server (an activity in one stage only, a reference only after the grant, counters in step); and every other org collection is already server-written. Text edits stay cheap on the client: save on leaving the field, optimistic state, a quiet "saved" mark. No write per keystroke.

## 2. Server (lane B1)

New folder `functions/src/organizations/process/`, exported from `functions/src/index.ts`. All callables: `onCall({ region: functionConfig.region, memory: '512MiB' })`, caller checked with `requireOrgRole(uid, organizationId, [owner, admin])`. Every optional request field accepts `null` as "absent" (valibot `nullish`, one `nullToUndefined` helper). Every process write is one `db.runTransaction` that bumps `version`.

| Callable | Request → response | Rules |
|---|---|---|
| `fn_studioProcessCreate` | `{ organizationId, name, goal, alreadyHappened?, processId? }` → `{ processId }` | Creates the top Statement with `buildTopQuestion` + `topQuestionWrites` and the process document in one commit. Status `planning`. A retry with the same client-minted `processId` returns the existing one. |
| `fn_studioProcessUpdate` | `{ organizationId, processId, patch: { name?, goal?, status?, closingNote?, alreadyHappened?, stageOrder?, archived? } }` → `{ version }` | Head edit, end the process (`goalReached` / `goalNotReached` + `closingNote`, sets `endedAt`), reopen (`running`), reorder (`stageOrder` must be a permutation), archive. Archive of an owned top also sets the statement's `hide`; of a linked top it runs the existing unlink writes. |
| `fn_studioProcessStageSave` | `{ organizationId, processId, stageId, stage: Partial<fields>, position? }` → `{ stageId, version }` | Upsert. An absent field is unchanged; `null` clears. Tool may change only while the stage has no activities (`failed-precondition`). Sources must exist in the process and not be the stage itself. The first stage set to `open` moves a `planning` process to `running`. New stages default to `closed` when `alreadyHappened`. Also saves `keyNumbers`, `skipReason`, `outsideLinks`. |
| `fn_studioProcessStageRemove` | `{ organizationId, processId, stageId, unlinkActivities? }` → `{ removed }` | Refuses a stage with activities unless `unlinkActivities`. Removes the id from other stages' `sourceStageIds`. Idempotent. |
| `fn_studioProcessResolveRef` | `{ organizationId, refs: [{ kind, id }] }` (1–40) → `{ items: [{ kind, activityId, title, tool, startsAt?, endsAt?, allowed, reason? }] }` | Read-only dry run of the link check. Gives the stage name, tool and dates for pasted links. Surveys are not client-readable, so this is the only way to get a survey's title. |
| `fn_studioProcessLinkActivity` | `{ organizationId, processId, stageId, refs: [{ kind, id, label? }], move? }` (1–40) → `{ activityIds, version }` | See below. **All or nothing**: if any ref is refused or is not of the stage's tool, nothing is added and the error names the odd one (IA §11 rule 1). A ref already in this stage only has its label updated, which is also how labels are edited in one pass. |
| `fn_studioProcessUnlinkActivity` | `{ organizationId, processId, stageId, activityId }` → `{ removed }` | Removes the reference. Then, if the link record has `viaProcess` and no other process of the org references the activity, runs the unlink writes (demote `grantedTo`, delete the record). A child of the top goes to `detachedActivityIds`. Idempotent. |

Shared helpers: `processAccess.ts` (`loadProcessAnchor(organizationId, processId)`: an owned top, or a link record for that id), `processStore.ts` (transaction read, reconcile, write), `resolveActivityRef.ts`.

**"May this organization link this activity"** (`resolveActivityRef`, modelled on `loadLinkableStatement`):
- **statement:** the same circle-of-trust test. Extract it from `loadLinkableStatement` as `assertLinkableByOrg(statement, …)` and widen the accepted types to `question`, `document`, and `option` / `agreement` **with `isDocument === true`**. `fn_linkOrgStatement` keeps its question-only behaviour.
- **survey:** `resolveSurveyQuestion`, then the statement test on the head question.
- **tableAssignment:** read `tableAssignments/{id}`. Allowed when the caller is the host, or the host is one of the org's admins, or the caller is a system admin. Nothing is granted, because Tables has host-only authority.
- **Class lesson** (`isClassLesson`): the statement test, **plus** the caller must be the lesson's admin (`isWorkspaceAdmin`) or a system admin. **Reference only: no admin subscriptions, no link record.** A lesson can hold pupils' work; making every org admin its teacher is a privacy decision outside P1 (risk 3).
- **Tool match:** the server checks only `PROCESS_TOOL_REGISTRY[tool].refKinds`. The finer match (join vs main) is a client hint, because old Join sessions do not all carry `sourceApp`.

**Link order** (so a reference never exists without the authority behind it):
1. Resolve and authorize every ref.
2. For `statement` (not Class) and `survey` that the org neither owns nor has already linked: write the `OrganizationActivity` record with `viaProcess: true` and the admin subscriptions. Reuse `linkActivityWrites` with a new option `countAsBoardCard: false`, so `questionCount` is not incremented. `unlinkActivityWrites` gets the mirror option.
3. Transaction: add the references to the stage and to `activityIds`.

If an activity is already in another stage: `already-exists` with `details.stageId`; the client re-calls with `move: true`. A record left behind by a failed step 3 is harmless: it is hidden from the list, and the retry is idempotent.

**Reuse of `OrganizationActivity`: yes** for statements and surveys. It keeps three existing things working unchanged: `fn_studioSurveyStats`, the roster follow in `orgAuth.listOrgAdministeredQuestions`, and exact give-back on unlink. Tables and Class references live only in the stage.

**Tests:** `functions/src/organizations/process/__tests__/*.test.ts` with `fakeFirestore`, one file per callable plus `resolveActivityRef.test.ts`. Cover: role denied; null fields; legacy materialization (owned top with three children; linked survey); tool change blocked; source validation; move; idempotent retries; several refs with one refused → none added; no grant for Class and Tables; `questionCount` untouched; demotion on unlink; survey kept when another process still references it.

## 3. Key numbers in P1 (IA A10)

| Stage tool / reference | Live in P1 | Source | Typed |
|---|---|---|---|
| Question (MC question, Join, Freedi) | entered, suggested, rated | `questionProgress/{statementId}`, client listener (`useQuestionProgressByIds`) | anything else |
| MC survey (`survey` ref) | entered, responded, completed | `fn_studioSurveyStats`, unchanged; authorized by the link record | — |
| Tables | registered; title, status, event date | client `get` on `tableAssignmentCounters/{id}` and `tableAssignments/{id}` | number of tables (runs are host-only) |
| Sign | — | no aggregate verified readable; server read is P2 | comments, signatures |
| Class | — | P2 | students, tables |
| Outside the apps | — | — | all |

Typed numbers are `stage.keyNumbers`. Live numbers are computed at read and never stored. The UI marks which is which (UX §2.3).

## 4. Client (lanes B2, C1, C2)

**Routes** (`apps/studio/src/App.tsx`):

| Route | Screen |
|---|---|
| `/orgs/:orgId` | Processes |
| `/orgs/:orgId/processes/:processId` | Process |
| `…/stages/:stageId` (+ `?activity=:aId`) | Stage |
| `…/run/:aId` | RunView |
| `…/results/:aId` | SurveyResults |
| `…/plan` | PlanWithAI |

**Legacy** `/orgs/:orgId/questions/:qId/*` → `LegacyQuestionRedirect`:

| Old path | New path |
|---|---|
| bare | `processes/:qId` |
| `?activity=a` | the stage holding `a` (`s_a` when there is no stored document), with `?activity=a` kept |
| `/results` | `results/:qId` |
| `/run/:aId` | `run/:aId` |
| `/plan` | `plan` |

Other query params (`rate`, `surveyId`) are preserved.

**Data layer** (B2):
- `apps/studio/src/db/process.ts`:
  - `useOrgProcessDocs(orgId)`;
  - `useProcess(orgId, processId)` = `reconcileProcess(stored, live top + children + link)`;
  - `useProcessList(orgId)` = owned tops ∪ link records without `viaProcess`, minus ids in other processes' `activityIds` (IA Q9), minus archived;
  - `useStageActivities(stage)`: statements by id → run state and links; survey → link record and stats; tableAssignment → the two `get`s. A reference whose target is gone stays as "not found".
- `apps/studio/src/db/processFunctions.ts` — typed wrappers.
- `apps/studio/src/process/processView.ts` — pure: `nowAndNext`, `stageMismatch` (the three lines), `cardSummary` ("stage n of total", first open stage; IA §11 rule 4), `usedIn` (sources read forward), `defaultSources` (the previous stage, IA §11 rule 2).
- `apps/studio/src/utils/questionRef.ts`: `QuestionRefKind` gains `'tableAssignment'`; a `sessions/<id>` path, with or without `host/`, gives a tableAssignment; `t` joins `STATEMENT_KEYS`; `registration`, `table`, `screen`, `participants`, `preview`, `assignment`, `host`, `seat` join `NOT_AN_ID`. A Class or Join link stays kind `statement`; the tool comes from the loaded statement. New `parseQuestionRefs(text)` splits a paste of several links (lines or spaces).
- `apps/studio/src/utils/activityLinks.ts` (new, pure) — Tables host and participant URLs, Class `/t/:mid` and `/m/:mid`. Bases `TABLES_APP_URL` / `CLASS_APP_URL` in `config.ts` (`VITE_TABLES_APP_URL`, `VITE_CLASS_APP_URL`, declared in `vite-env.d.ts`).
- `apps/studio/src/firebase.ts` — add Storage and its emulator port (`VITE_EMULATOR_STORAGE_PORT`).

**Reuse, rewired** (B2):
- Move the kept pieces of `pages/QuestionDashboard/components/` to `pages/_activity/` (`git mv` plus import fixes): `DashboardDrawer`, `AddActivityModal`, `ConfirmDialog`, `ModalFrame`, `ShareModal`, `SendUpdateModal`, `ScheduledTimeline`, `EditScheduledActionModal`, `DraftFromResults`, `SeedSuggestions`, `PlanRatingCard`, `StatusToast`, `HomePreview` (with their `.module.scss`), and `useStatusWithUndo` (which lives in `pages/QuestionDashboard/`, not in `components/`).
- Importers outside those folders to repoint (checked 2026-12-06): `pages/RunView/RunView.tsx` (`useStatusWithUndo`), `pages/PlanWithAI/components/BuildBar.tsx` (`ConfirmDialog`), `App.tsx` (routes), `components/atomic/molecules/index.ts` (re-exports `QuestionCard`).
- `DashboardDrawer` takes its hrefs (`runHref`, `returnTo`) as props instead of building `/questions/` paths. The move control stays only for children of the top.
- `RunView` resolves the activity with `useStatement(aId)`, not from the top's children, so a linked session works. Follow-me shows only when `parentId === processId`. The back link goes to the stage.
- `SurveyResults` takes `:aId`: the link record when there is one, else `[aId]`.
- `useStudioNav`: "Questions" → "Processes".

**Components** — build the list in UX §8, split so no two parallel lanes touch one file:

| Lane | Builds (UX §8 numbers) |
|---|---|
| B2 | Atoms 1–5: `Tag` modifiers, `.stage-mark`, `.fact-icon`, `.key-number`, `.segmented-control--wrap` (ChoiceGroup). Molecules 7 and 12: `.process-head`, `.activity-finder` (lifted from `AddExistingQuestionModal`; used by both C lanes). Stage-state tokens in `_tokens.scss`. An **empty partial for every other new block of UX §8**, wired into the `styles/{atoms,molecules,organisms}` indexes, so C lanes only fill files and never edit an index. |
| C1 | 8 `.stage-row`, 9 `.process-card`, 16 `.process-path`, 17 `.stage-form`; pages `Processes`, `Process`; steps `NewProcessStep`, `StageStep`, `EndProcessStep`. |
| C2 | 10 `.stage-sources`, 11 `.stage-note`, 13 `ActivityBoard` / `ActivityRow` (at `components/atomic/molecules/ActivityBoard/`; an older `components/ActivityRow.tsx` also exists; label cell; no type or order cell inside a stage), 14 presentation map (Tables, Class, outside); page `Stage`; step `LinkActivityStep`. |
| D | The wide layout "stage beside the compact path" (UX decision 2): needs C1's path and C2's stage together. |

**Screens** (C1, C2): as drawn in the UX doc, with every state of IA §7.
- **C1:** Processes (replaces `OrgQuestions`); New process step (replaces `NewQuestionModal`); Process (replaces `QuestionDashboard`); End the process and reopen; edit and archive from the head's menu; Share and Send update in the head's menu (IA §11 rule 6); Add / edit stage step, including one or several pasted links through `fn_studioProcessResolveRef`, the previous stage pre-ticked as a source, and landing on the stage after save when `alreadyHappened`.
- **C2:** Stage (full screen); Link an existing activity step (the picker also lists `isDocument` subscriptions and the process's detached activities; the label field offers the labels used in the stage's sources); labels edited in one pass; activity rows and the existing panel; create-in-stage (`fn_createOrgStatement` then link; hidden on a process whose top is a linked item); sources and "used in"; key numbers, typed and live; outside links and file upload; mismatch lines; skip with Undo and reason.

**i18n:** all keys of IA §3 and §11 in all seven files, added once by B2: the plain keys, the `process.*` keys, the "Keys to add" list and the §11 table. B2 places them in one block with `"Processes"` first and `"Stages"` last, at least ten lines apart. In batch C, C1 inserts its extra keys right after `"Processes"` and C2 right after `"Stages"`, so the two branches merge without touching the same hunk. `"From"` already exists (he "מ") and is reused. Hebrew is as written in the IA; the other five languages are translated by the lane and listed in its report.

**Deleted** (C1, after its screens replace them): `pages/OrgQuestions/` (all, including `OnboardingCard` and `useQuestionRollups`; `AddExistingQuestionModal` is lifted into `.activity-finder` by B2 first), `QuestionDashboard.tsx`, `useQuestionDashboardData.ts`, `QuestionHeader`, `EmptyActivities`, `LinkedSurveyCard`, `EditQuestionModal`, `QuestionDashboard.module.scss`, the `QuestionCard` molecule (and its re-export), and their tests. **Not deleted:** `ActivityBoard` / `ActivityRow` (C2 reuses them).

**Kept:** everything under `pages/_activity/`, `RunView`, `SurveyResults`, `PlanWithAI` (vocabulary is P3), `FacilitateDrawer`. The retired keys stay in the language files for other apps.

## 5. Lanes

### A — types, pure logic, registry (t1)
- **Owns:** `packages/shared-types/src/models/{studio,event,organization,collections}/**`, `packages/shared-types/src/index.ts`, `packages/event-core/src/deriveActivities.ts`, `functions/freedi-shared-types-*.tgz`.
- **Tasks:** §1 in full.
- **Tests:** `studio/__tests__/StudioProcess.test.ts` (schema accepts and rejects, limits) and `studioProcessLogic.test.ts` (reconcile: legacy owned, linked survey, stored plus an unplaced child, detached ignored; `toolOfStatement` for each tool; `invalidSourceIds`).
- **Evidence:**
  - `cd packages/shared-types && npm run build && npx jest --maxWorkers=2 src/models/studio src/models/event` green.
  - `cd packages/event-core && npm run build && npx jest --maxWorkers=2` green, existing tests unchanged.
  - `cd functions && npm run build` green; the repacked tgz is committed. If types look stale, delete `functions/node_modules/@freedi`.
  - Root `npm run typecheck` green.

### B1 — callables, rules, backend e2e (t2)
- **Owns:** `functions/src/organizations/process/**`, `functions/src/organizations/orgActivities.ts`, `fn_linkOrgStatement.ts`, `fn_unlinkOrgStatement.ts`, `functions/src/index.ts`, `firestore.rules`, `storage.rules`, `tests/rules/studio-process.test.mjs` (new), `tests/rules/storage.test.mjs`, `apps/studio/scripts/**`. If the shared-types contract has a gap, B1 alone may edit `packages/shared-types` (optional fields only) and repack.
- **Tasks:** §2; the rules of §1; the rules tests; the e2e script.
- **Rules tests:** member and viewer read; stranger and signed-out denied; list needs the `organizationId` filter; no client create, update or delete, org owner included; system admin reads. Storage: admin writes, viewer reads only, stranger denied, over 20 MB denied.
- **e2e script:** move the helpers to `apps/studio/scripts/lib/emulator.mjs`, with ports from the environment (`FIREBASE_AUTH_EMULATOR_HOST`, `FIRESTORE_EMULATOR_HOST`, functions host, solo defaults). Add a `process` section to `e2e-backend.mjs`, runnable alone with `--only=process` (the AI-planner sections need an LLM key and must not gate this work). Checks: create a process; save six stages; resolve and link a statement, a survey, a seeded `tableAssignments` doc and a seeded lesson; twelve refs in one call; one bad ref among them → none added; a stranger's statement and a foreign registration are refused; move; unlink demotes; a legacy top materializes on first edit with `s_<id>` stages; reorder; end and reopen.
- **Evidence:**
  - `cd functions && npm run build && npx jest --maxWorkers=2 src/organizations` and `npm run typecheck` green.
  - `npm run emulators:solo` up, then `FIRESTORE_EMULATOR_PORT=8101 STORAGE_EMULATOR_PORT=9219 npm run test:rules`: all suites green, including the old ones.
  - `npm run solo -- node apps/studio/scripts/e2e-backend.mjs --only=process`: every line `PASS`.

### B2 — client base (t3)
- **Owns:** `apps/studio/src/{App.tsx,config.ts,firebase.ts,vite-env.d.ts}`, `src/db/process*.ts`, `src/process/**`, `src/utils/{questionRef,activityLinks}.ts` and their tests, `src/pages/_activity/**` (the move), `src/pages/_process/**`, `src/pages/RunView/**`, `src/pages/SurveyResults/**`, `src/pages/_shared/useStudioNav.tsx`, `src/styles/**` indexes and `_tokens.scss`, its own components under `components/atomic/**`, `packages/shared-i18n/src/languages/*.json`.
- **Tasks:** §4 data layer; routes with **placeholder** pages for Processes, Process and Stage; the legacy redirect; its components (table above); the i18n block. `pages/QuestionDashboard` and `pages/OrgQuestions` stay compiling (imports updated) until C1 deletes them.
- **Tests (vitest):** `questionRef.test.ts` new cases (Tables host and participant links, Class `/t/:mid/registration`, several links in one paste, a bare UUID is still a statement, old cases unchanged); `activityLinks.test.ts`; `processView.test.ts`; `LegacyQuestionRedirect.test.tsx` for each legacy path; `process.test.ts` for the `useProcessList` filter; a test per new component.
- **Evidence:**
  - `cd apps/studio && npm run typecheck && npm run lint && npx vitest run --maxWorkers=2 && npm run build` green.
  - `cd packages/shared-i18n && npx jest --maxWorkers=2` green (parity test).
  - `grep -rn "/questions/" apps/studio/src` shows only the redirect and its test.

### C1 — Processes, Process, steps (t4)
- **Owns:** `apps/studio/src/pages/{Processes,Process}/**`, `pages/_process/**`, its own components and their SCSS partials (table above), deletion of the old pages (§4). Language files: insert after `"Processes"` only.
- **Tests:** a component test per screen state of IA §7: empty for manager and viewer; loading; error with retry; goal missing; ended with reopen; viewer sees no edit control. Also add-stage with one and with several pasted links (mock `fn_studioProcessResolveRef`), the pre-ticked source, and source validity.
- **Evidence:** the four Studio commands of B2; `ls apps/studio/src/pages/OrgQuestions` fails. Live check on the solo suite: `cd apps/studio && VITE_USE_EMULATORS=true npm run solo -- npx vite --port 3108`, with a screenshot of Processes and Process at 375px and wide, in Hebrew.

### C2 — Stage, link step, numbers, outside material (t5)
- **Owns:** `apps/studio/src/pages/Stage/**`, its own components and their SCSS partials (table above). Language files: insert after `"Stages"` only. The file-upload commit is last and separable.
- **Tests:** stage states (planned with no activity, outside the apps, closed, skipped, activity not found, invalid source, the three mismatch lines); link step (not found, already in another stage → move, not allowed, survey with no title, mixed tools refused); key numbers, live versus typed; above eight activities the filter and search appear.
- **Evidence:** the four Studio commands. Live check on the alt suite (`firebase.alt.json`, vite `--port 3118`); skip it if the machine is short of memory, because D covers it.

### D — wide layout, verification, stand-ins, sweep (t6)
- **Owns:** the stage-beside-path layout (`pages/Stage`, `pages/Process` layout files only), `apps/studio/scripts/seed-process-standins.mjs` (new), fixes anywhere in `apps/studio/src`, leftover i18n keys.
- **Tasks:** the wide layout; §6 below; the i18n sweep (every `t(` / `tWithParams(` key under `pages/{Processes,Process,Stage,_process,_activity}` exists in all seven files).

### E — Studio buttons and motion to `ui-polish` (t7, only if Tal says yes)
Studio's `secondary` button is a bordered pill and `--motion-base` / `--motion-slow` are shorter than `ui-polish` asks (flat tinted pill, no border; menu 0.32s, panel 0.42s). The change is in `packages/shared-styles` / Studio tokens and touches every Studio screen, so it runs alone after D, with before/after screenshots of five existing screens.

## 6. Verification

1. **Unit:** the per-lane commands. Always `--maxWorkers=2`; never an uncapped jest.
2. **Rules:** `FIRESTORE_EMULATOR_PORT=8101 STORAGE_EMULATOR_PORT=9219 npm run test:rules` on the merged `dev`.
3. **Backend e2e:** `npm run solo -- node apps/studio/scripts/e2e-backend.mjs --only=process`.
4. **Stand-ins:** `npm run solo -- node apps/studio/scripts/seed-process-standins.mjs`. On the solo emulator, with owner-bypass writes, it creates a consultant user, the organizations "הזורע (דמה)" and "כורזים (דמה)", and **outside those organizations**: an MC survey (two questions, a few `surveyProgress` docs); one `tableAssignments` doc with the consultant as host, plus its counter; twelve Join sessions; thirteen Sign documents (one `StatementType.document`, twelve `option` with `isDocument: true`); one Class lesson (`statementSettings.lessonPlan`); one legacy org top question with three children and no process document. It prints the app-shaped links to paste.
5. **Browser walkthrough** (D; solo suite, Studio on 3108, sign in through the Auth emulator). Evidence is a checklist with a screenshot per row:
   - **Korazim, as "enter a process that already happened":** new process, "already happened" ticked → stage 1: paste the survey link, the tool is recognised as Mass Consensus and live counts show → stage 2: paste the Tables host link, "registered" shows, source 1 → stage 3: twelve session links in one paste, labels "שולחן n · נושא" in one pass, sources 2 and 1 → stage 4: twelve documents taking the same labels, purpose decide → end the process, goal reached. Count the actions; the UX target is about 72.
   - **Hazorea:** six stages, three "outside the apps" with a link, a file and typed numbers; stage 4 tool swap Join → Class with no activities; stage 5 sources 4 and 3 (the path shows the ↑3 mark); skip a stage and see "a source of this stage is no longer valid" on its dependant.
   - **Legacy:** the old `/orgs/:orgId/questions/:qId?activity=:aId` URL lands on the stage with the panel open. The first edit (add the goal) writes the document and the stage URLs still resolve.
   - **Viewer and stranger:** a viewer sees no edit control; an outsider lands on the organization picker.
   - **Hebrew RTL** and **phone width** (375px): Processes, Process, Stage, add-stage step, link step. No horizontal scroll; head and trail readable; the head stays 56px.
   - Read the console after each screen: no errors.
6. **Whole-package checks on merged `dev`:** Studio (typecheck, lint, vitest, build); functions (build, typecheck, `npx jest --maxWorkers=2 src/organizations`); shared-types and event-core (build and jest); shared-i18n (jest); root `npm run typecheck` (the main app consumes event-core).

## 7. Risks and open engineering questions (with the answer to use)

1. **Document id.** `{organizationId}--{processId}`, not the bare statement id (tenant isolation).
2. **Registry.** `ProcessTool` beside `ActivityType`; do not extend the enum.
3. **Class lessons and admin rights.** Link by reference only, no grant, and the caller must already be the lesson's admin. Granting org admins teacher rights waits for a `privacy-guardian` review (P2).
4. **Sign documents that are `option` or `agreement` statements.** Accept them when `isDocument === true`. Without this the acceptance test fails on real data.
5. **Tables registrations hosted by someone outside the organization.** Refused, except for a system admin. Tal is a system admin, so the real entries work; other consultants link their own.
6. **Create an activity inside a process whose top is a linked item.** Not offered in P1 (`loadOrgTopQuestion` refuses); only "link an existing activity".
7. **"Remove from this stage" on a child of the top.** It goes to `detachedActivityIds`, is listed first in the link picker, and is never deleted. Archive stays a separate action.
8. **Activities the AI planner builds after a document exists.** They show as derived trailing stages and are folded in on the next write (reconcile). The planner is not changed (P3).
9. **`questionCount`.** Stage links do not count as board cards (`countAsBoardCard: false`).
10. **Callable latency on text fields.** Save on leaving the field, optimistic. No `minInstances`.
11. **Two admins editing at once.** Per-field patches inside a transaction; the last write wins per field. No version check in P1.
12. **Rules list query.** Every Studio read of `studioProcesses` must carry the `organizationId ==` filter, or the listener fails for everyone.
13. **Outside files.** In scope (IA A4). If C2 runs long, the upload commit is the one to hold back, and only with Tal's yes.
14. **shared-types after batch A.** Frozen; only B1 may add optional fields, and it repacks the tgz. A tgz merge conflict is repacked, never picked by side.
15. **event-core refactor.** Names are re-exported; rebuild `shared-types` and then `event-core` before any app typecheck.
16. **Emulators.** B1 and C1 use the solo suite, C2 the alt suite, D solo. Never the default ports. Studio dev ports 3108 and 3118, never 3008.
17. **Legacy process status.** Never derived as ended. Old "closed questions" read as running until the manager ends them.
18. **Unverified, check before coding:** whether `fn_studioPlanBuild` or `scheduledActionExecutor` embed `/questions/` links in emails or notifications (a grep of `functions/src` for `orgs/` found none); whether a lesson statement is readable by a non-teacher org member (`firestore.rules` statements block) — if not, the stage row shows the stored `title` and "open in Class". **Checked 2026-12-06:** no `/questions/` Studio link is built in `functions/src`; a lesson is `get`-readable by any signed-in user (statements `allow get` is closed only for `isClassHomeData`), so the stored-title fallback is needed only for a deleted lesson.

## 8. Deploy command list (for Tal; nothing is run by the plan)

```
npm run deploy:rules:prod
npm run deploy:f:prod -- fn_studioProcessCreate fn_studioProcessUpdate fn_studioProcessStageSave fn_studioProcessStageRemove fn_studioProcessLinkActivity fn_studioProcessUnlinkActivity
# wait about a minute
npm run deploy:f:prod -- fn_studioProcessResolveRef fn_linkOrgStatement fn_unlinkOrgStatement
npm run deploy:studio
```
- **Rules:** `firestore.rules` and `storage.rules`, whole files. Check first that `dev` holds no other unreleased rule change.
- **Indexes:** none (`firestore.indexes.json` is not touched). Never `--force`.
- **Functions:** seven new, two changed (`linkActivityWrites` / `unlinkActivityWrites` gained an option), in two batches of at most six. Functions go before hosting. Prod is `wizcol-app`.
- **Hosting:** Studio only. No other app changes behaviour; the event-core change is a re-export.
- To try it on the test project first: `deploy:rules:test`, `deploy:f:test -- …`, `deploy:studio:dev`.

**After deploy (Tal, by hand):**
1. In Studio → Organizations, check that the Hazorea and Korazim organizations exist and that you are owner; open them if not.
2. In each, "תהליך חדש": name and goal. Korazim's goal in your own words (IA A6); Hazorea's is in IA §2.2. Tick "התהליך הזה כבר קרה".
3. Add the stages of IA §2.2 in order, pasting each survey, document, session and registration link from its app.
4. Supply the three owed facts (IA Q8): Korazim's goal, who saw Hazorea's second Sign, and whether Hazorea's goal was reached (then "סיום התהליך").
5. Open one old bookmark (`/orgs/…/questions/…`) and confirm it lands on the process.
6. If a link is refused as "not created by anyone in this organization", link it while signed in as system admin.

## 9. Out of scope

- **P2:** "close the stage and continue"; help built on sources; creating Tables registrations or Class lessons from Studio; server reads for Sign, Class and table counts.
- **P3:** saved plans; the AI planner in the process vocabulary; PLAYBOOK changes; `StudioPlanActivity.role` → `StagePurpose`.
- Renaming inside Tables and Class (IA Q6). Audience access restriction (IA A2). The participant preview (`HomePreview`) on the process. Any participant-facing "where this came from" line. Any migration of existing data. Any write to production.

Nothing here blocks them: the `…/stages/:stageId/close` and `/orgs/:orgId/plans` routes are free; sources are already stored per stage; `ProcessTool` and `StagePurpose` are the types P3 maps onto; reference-only links for Class and Tables can gain grants later without a data change.

## Files to read first

- `docs/ia/studio-process.md`, `docs/design/studio-process-ux.md`
- `functions/src/organizations/orgActivities.ts`, `fn_linkOrgStatement.ts`
- `packages/shared-types/src/models/organization/Organization.ts`
- `apps/studio/src/db/orgActivities.ts`, `apps/studio/src/App.tsx`, `apps/studio/src/utils/questionRef.ts`
- `apps/studio/src/pages/QuestionDashboard/components/DashboardDrawer.tsx`, `apps/studio/src/pages/RunView/RunView.tsx`
- `firestore.rules` (organizations block; Tables block), `packages/event-core/src/deriveActivities.ts`
- `apps/studio/scripts/e2e-backend.mjs`, `functions/src/tableAssignment/tablesAccess.ts`, `functions/src/classroom/classroomAccess.ts`
