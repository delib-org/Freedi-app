# Main app: Number of stakeholders at question creation, and phrasing help for answers — IA spec

Status: draft
Date: 2026-12-02
Supersedes: none. Labels follow `docs/ia/main-people-settings.md` and `docs/ia/stakeholder-count-n.md`.

Evidence level: read the code on `dev` (00ccdbb60). Nothing was run in a browser or on the emulator.

Two small additions to existing flows. No new screens, routes or navigation nodes.

- **A.** Ask for the number of stakeholders when a question is created.
- **B.** "Help me phrase it": a participant can ask AI for a clearer wording of their answer before adding it.
  - **Update 2026-12-06 (Tal):** the help now gives a wording that is **clear and neutral**, so every participant reads the answer the same way. Neutral means plain descriptive language with no insults, labels, sarcasm, slogans or loaded words. It does not mean weaker: the proposal, its position, its strength and every specific stay. The button reads "Make it clear and neutral" / "נסחו לי ברור וניטרלי"; the i18n keys (`phrasing.*`) keep their names and the labels in section 3 are updated. Where this spec still says "Help me phrase it" or "a clearer wording", read the new label. The same button, with the same server prompt (`improveSuggestion`, mode `phrasing`), is in Mass Consensus's add-answer box (`SolutionPromptModal`, through the route `/api/ai/phrase-answer`).

## 0. Findings in the code

1. **Questions are created in two live sheets**, not one:
   - `src/view/pages/home/askQuestion/AskQuestionSheet.tsx` (+ `useAskInSpace.ts`): Home, the nav "+", the header Menu row "Ask a question" on a group, `AppThinkingSpace`.
   - `src/view/pages/statement/components/addStatement/AddStatementSheet.tsx` with intent `question` (+ `useCreateStatementFlow.ts`): `StatementBottomNav` (simple and compound question), `MindMap`, `AddButton` on `GroupPage`, any `openAddStatement` / `setNewStatementModal`.
2. **Answers are added in two live sheets**, both over the same `useCreateStatementFlow`:
   - `src/view/pages/statement/components/questionScreen/AddAnswerSheet.tsx`: the "+ Add an answer" button on the Answers tab (`AddAnswerFab`), the phone nav "+", `?compose=solution`. This is the main one.
   - `AddStatementSheet.tsx` with intent `answer`: bottom nav, mind map, legacy openers.
3. **The number is inherited** self → parent → top (`resolveStakeholderCount`, `src/helpers/stakeholderInheritance.ts`). Absent means open population. A question cannot declare "open" under a parent that has a number; it can only inherit or type its own.
4. `createStatementWithSubscription` copies only `statementType` and `compoundSettings` from `newStatement`. It does not carry `evaluationSettings` today.
5. `enableAIImprovement` has no screen. It is read once, as `Boolean(...)`, in `statementSettingsCont.getStatementSettings`, which turns "never set" into `false`. Nothing writes it, so stored data has no accidental `false`.
6. **The server prompt does the opposite of what Tal asked.** The no-instructions branch of `improveSuggestion` (`functions/src/services/ai-service.ts`) says "make the point more compelling" and "expand the description". Phrasing help needs its own mode on the server: keep the meaning and the specifics, one idea, no added content, not more generic, do not add a description where there was none.
7. `improveSuggestionWithTimeout` waits 45 s by default. Too long for a participant on a phone.
8. The i18n keys `Enable AI suggestion improvement` and `Use AI to improve and refine user suggestions` are used by no component in the main app.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Host (creator or admin of the question) | Say how many people the decision concerns while asking the question, in one tap or none | "N", "target population", "confidence index", a blocked submit |
| Participant adding an answer | Get a clearer wording of their own idea, and decide alone whether to use it | A wording that replaces theirs without asking; a locked draft; AI text added automatically |
| Participant asking a follow-up question under someone else's question | Ask the question | The stakeholders block (the question inherits) |

## 2. Object model

No new objects.

- **Stakeholder count** = `evaluationSettings.targetPopulation` on a Statement of type question (or on a group, see A3). A positive whole number, or absent. Absent = inherit from parent, then top; absent everywhere = open population. Lifecycle: absent → declared → changed → cleared (inherits again). Editing after creation stays where it is: Host → People → Stakeholders (`ConfidenceIndexSettings`).
- **Phrasing proposal** = a clearer wording of the participant's draft, returned by `improveSuggestion`. It lives only in the open sheet. It is never stored, never published by itself, and leaves no mark on the answer. Lifecycle: none → asked → shown → used / edited / dropped.
- **Phrasing help setting** = `statementSettings.enableAIImprovement` on the question. Absent or `true` = on. Only an explicit `false` = off. Not inherited: each question has its own.

Mapping onto the tree: the count sits on the question (child of a group or of `top`); the answer is an option whose `parentId` is the question; the setting is read from that parent question.

## 3. Labels

### Decision on the term
Keep **"Number of stakeholders" / "מספר בעלי העניין"** as the one name of the number. It is already the label in main People, in MC, and in all 7 language files. Do not introduce "group size" / "גודל הקבוצה": "קבוצה" already means the space the question lives in (`people.sameAsGroup` = "כמו הקבוצה").

In the creation sheet the term alone is too abstract, so a plain lead question sits above it and the number field keeps the existing label. The host then finds the same words later in People.

The number means **everyone the decision concerns**, as the existing hints say, not "who will show up". At the event that started this, the two were the same (5 and 5). See open question 1.

### A. Stakeholders block (new keys in all 7 files: en, he, ar, de, es, fa, nl)
| Concept | EN | HE | i18n key |
|---|---|---|---|
| Lead question | How many people does this decision concern? | לכמה אנשים ההחלטה נוגעת? | NEW `ask.stakeholders.lead` |
| Optional tag | Optional | אופציונלי | `Optional` (exists) |
| Choice 1 | A known number | מספר ידוע | NEW `ask.stakeholders.known` |
| Choice 2 | A wide, open public | ציבור רחב ופתוח | NEW `ask.stakeholders.open` |
| Number field | Number of stakeholders | מספר בעלי העניין | `Number of stakeholders` (exists) |
| Helper, choice 1 | Count everyone it concerns, also people who will not take part. | סופרים את כל מי שההחלטה נוגעת להם, גם מי שלא ישתתפו. | NEW `ask.stakeholders.knownHint` |
| Helper, choice 2 | No number. The score is careful, as for a small sample of a large public. You can add a number later, in People. | בלי מספר. הציון זהיר, כמו מדגם קטן מציבור גדול. אפשר להוסיף מספר אחר כך, ב"אנשים". | NEW `ask.stakeholders.openHint` |
| Inherited | Same as the group | כמו הקבוצה | `people.sameAsGroup` (exists) |
| Inherited value | Group is: {{value}} | בקבוצה: {{value}} | `people.groupIs` (exists) |
| Inherited from a question | from the parent question | מהשאלה שמעל | `people.stakeholders.fromParent` (exists) |
| Override | Change for this question | שינוי לשאלה הזו | `people.changeHere` (exists) |

Code type: `evaluationSettings.targetPopulation`. No route segment. Synonyms to keep out of the UI: "N", "target population", "group size", "participants expected".

### B. Phrasing help (new keys in all 7 files)
| Concept | EN | HE | i18n key |
|---|---|---|---|
| The feature (one name everywhere) | Clear and neutral wording | ניסוח ברור וניטרלי | NEW `phrasing.name` |
| Entry point | Make it clear and neutral | נסחו לי ברור וניטרלי | NEW `phrasing.ask` |
| Loading | Working on the wording… | מנסחים… | NEW `phrasing.loading` |
| Stop waiting | Cancel | בטל | `Cancel` (exists) |
| Proposal intro | A clear, neutral wording of your idea that everyone can read the same way. You decide. | ניסוח ברור וניטרלי לרעיון שלך, שכל אחד יקרא אותו אותו דבר. ההחלטה שלך. | NEW `phrasing.intro` |
| Before | Your wording | הניסוח שלך | NEW `phrasing.yours` |
| After | Suggested wording | ניסוח מוצע | NEW `phrasing.suggested` |
| Accept | Use this wording | להשתמש בניסוח הזה | NEW `phrasing.use` |
| Edit | Edit this wording | לערוך את הניסוח | NEW `phrasing.edit` |
| Keep own | Keep my wording | להישאר עם הניסוח שלי | NEW `phrasing.keep` |
| Same text came back | Your wording is already clear and neutral. Nothing to change. | הניסוח שלך כבר ברור וניטרלי. אין מה לשנות. | NEW `phrasing.same` |
| Error or timeout | We could not suggest a wording now. Your text is unchanged. | לא הצלחנו להציע ניסוח עכשיו. הטקסט שלך נשאר כמו שהוא. | NEW `phrasing.error` |
| Retry | Try again | לנסות שוב | `question.sheet.retry` (exists) |
| AI unavailable | Phrasing help is not available right now. You can add your answer as it is. | העזרה בניסוח לא זמינה כרגע. אפשר להוסיף את התשובה כמו שהיא. | NEW `phrasing.unavailable` |
| Settings toggle | Clear and neutral wording | ניסוח ברור וניטרלי | `phrasing.name` |
| Toggle description | Participants can ask AI for a clear, neutral wording of their answer. They choose whether to use it. | משתתפים יכולים לבקש מה-AI ניסוח ברור וניטרלי לתשובה שלהם. הם מחליטים אם להשתמש בו. | NEW `phrasing.settingDesc` |

Code type: `statementSettings.enableAIImprovement` (name stays; it is in the shared schema), server function `improveSuggestion`.

Label rules:
- `phrasing.keep` is deliberately not the existing `Keep mine` ("להשאיר את שלי"). In the similar-answers step `Keep mine` publishes the answer. Here nothing is published, so one label must not cover both.
- Do not use "improve" / "שיפור" for B. That word belongs to the existing after-discussion flows on a published answer (`improve.*`, "Improve with AI"). B is before publishing and about wording only.
- Retire, do not reuse: `Enable AI suggestion improvement`, `Use AI to improve and refine user suggestions` (unused, and they say "improve").
- Optional: add "עזרה בניסוח" / "phrasing help" to `host.aiDesc` so the AI card's description names it.
- he and en are given here. The other five languages are written by the implementer and listed for a native read.

## 4. Hierarchy (per role)

No new nodes; depth unchanged.

Role: Host
```
0 Home
1   Ask a question (AskQuestionSheet): space, question, stakeholders block (new, last before the submit)
1   Question
2     Add (AddStatementSheet, intent question): title, description, stakeholders block (new)
2     Host → People → Stakeholders (exists; where the number is changed later)
2     Host → AI → "When people submit" → Phrasing help (new toggle, first in the list)
```

Role: Participant
```
0 Home
1   Question, Answers tab
2     Add an answer (AddAnswerSheet): text, "Help me phrase it" (new), Add
```

## 5. Navigation model
- Global, local, back paths, deep links, URLs: unchanged. `?compose=solution` still opens the answer sheet in its writing state.
- Contextual: the proposal view replaces the writing view inside the same sheet (as the similar-answers view does today). Every action in it returns to the writing view. Closing the sheet from the proposal view behaves like closing from the writing view.
- The helper under choice 2 names where the number can be set later ("People"); it is text, not a link, because the question does not exist yet.

## 6. Placement, rules and task flows

### A. Where the stakeholders block goes
| Entry point | Component | In scope | Placement |
|---|---|---|---|
| Home, nav "+", group Menu "Ask a question" | `AskQuestionSheet` / `useAskInSpace` | Yes | After the "Your question" field, before the stage hint and the submit |
| Add inside a question or group, mind map, group `AddButton` | `AddStatementSheet`, intent `question`, commit `db` | Yes | After the description field |
| Same sheet, intent `answer` or `group`, or commit `storeTemp` | `AddStatementSheet` | No | Not shown |
| Sub-question from an answer card, chat message, old mind map | `CreateStatementModal` (legacy) | No | Inherits. Retire the modal separately. |
| Compound-question steps, promote option to sub-question, send to Sign | `controllers/db/compoundQuestion/*` | No | Created by the system; inherit |
| MC surveys, Class, Join, Studio | other apps | No | Covered by `stakeholder-count-n.md` or later specs |

Rules:
- **A1. Who sees it.** The block shows when the new question's parent is `top`, a new space, or a space/question the person hosts (admin or creator). Otherwise it is hidden and the question inherits.
- **A2. Nothing above has a number** (parent `top`, or no number on parent and top): the lead question with two choices, none preselected. Choice 1 reveals the number field. Choice 2 and "no choice" both store nothing. The submit is never blocked by this block.
- **A3. "New space" in `AskQuestionSheet`:** the number is written on the new space, not on the question, so the next questions in that space show "Same as the group". For an existing space or no space, the number is written on the question only. An existing space is never changed from this sheet.
- **A4. Something above has a number:** show "Same as the group" with the value (`people.groupIs`, or the value with `people.stakeholders.fromParent`), selected, and "Change for this question", which reveals the number field prefilled with the inherited value. There is no "open public" choice here (finding 3).
- **A5. Changing the space chip** in `AskQuestionSheet` re-evaluates A2/A4 and keeps a number the person already typed.
- **A6. Input.** Whole numbers from 1. Empty, 0, negative or not a number count as "no number" (same as `parseCount` in `ConfidenceIndexSettings`). No error message for these; the field is optional.
- **A7. Writing.** The number goes into the same write that creates the statement (`evaluationSettings.targetPopulation`), not a second update. No recalculation is needed: a new question has no ratings.

Role: Host, task: ask a question for a known group (4 steps; was 3)
1. Home — tap "Ask a question".
2. AskQuestionSheet — type the question.
3. Same sheet — tap "A known number", type 5.
4. Tap "Ask". The question opens with 5 stakeholders.

Role: Host, task: ask a question for an open public (3 steps; unchanged)
1. Home — tap "Ask a question".
2. Type the question (optionally tap "A wide, open public").
3. Tap "Ask". Nothing is stored; the score stays open-population.

Role: Host, task: second question in a space that has a number (3 steps)
1. Space — Add → question.
2. Type the title. The block shows "Same as the group" and "Group is: 5".
3. Tap "Ask". The question stores nothing and inherits 5.

Edge cases:
- Parent has a number, host wants another: "Change for this question" → type → stored on the question.
- Host leaves the block untouched: creation works as today.
- Host picks "A known number" and leaves the field empty: treated as no number, no error.
- New space is created but the question write fails (`partial` error): the space already holds the number; on retry the space chip is selected and the block shows it as inherited.
- Later the group really is bigger or smaller: Host → People → Stakeholders, with the existing recalculate under "More".

### B. Where "Help me phrase it" goes
| Entry point | Component | In scope | Placement |
|---|---|---|---|
| "+ Add an answer" on the Answers tab, phone nav "+", `?compose=solution` | `AddAnswerSheet` | Yes | In the writing view, between the text field and the "Add" button |
| Bottom nav, mind map, legacy openers | `AddStatementSheet`, intent `answer`, commit `db` | Yes | Same shared block, after the description field |
| Structured-debate refinery (pre-check on) | `IdeaRefineryModal`, `StatementBottomNav.handlePublishRefinedIdea` | No | Help is hidden when the pre-check is on; the refinery already rewrites |
| Bulk add by the host | `BulkAddOptions` | No | — |
| Chat input, answer chat sheet, cluster board | `ChatInput`, `AnswerChatSheet`, `ClusterBoard` | No | Not answers written by a participant in a sheet |
| Editing or improving a published answer | `improve.*`, `createImprovedAnswer`, `PopperHebbianDiscussion` | No | Different concept, keeps its own name |
| MC, Join, Sign, Class | other apps | No | Later specs. The setting is in the shared schema, so they can read the same field. |

Rules:
- **B1. Shown when** the parent is a question, the intent is `answer`, commit is `db`, the structured-debate pre-check is off, and `enableAIImprovement !== false`. One helper reads the setting everywhere; the `Boolean(...)` read in `statementSettingsCont` must not be used for it.
- **B2. Only on request.** No call is made until the participant taps. Nothing is rewritten on submit.
- **B3. The help step never publishes.** Every exit returns to the writing view; "Add" stays the one publish action. The checks the host turned on (split, similar answers) run afterwards, at submit, on whatever text is in the field.
- **B4. The participant's text is never lost.** It is kept until they choose "Use" or "Edit".
- **B5. No mark** is left on an answer that used a proposal. The participant owns the wording.
- **B6. The proposal** is in the language of the draft, covers title and description together, and adds no description when there was none.

States of the block (all inside the writing view of the sheet):
| State | What the participant sees | Exits |
|---|---|---|
| Hidden | Nothing (B1 not met) | — |
| Idle, text too short | Entry point present but inactive, same minimum as the "Add" button (`VALIDATION.MIN_TITLE_LENGTH`). No extra message. | Type more |
| Idle | "Help me phrase it" | Tap → Loading |
| Loading | "Working on the wording…"; text field read-only; "Add" inactive | Result; "Cancel" → Idle, text unchanged |
| Proposal | Intro, "Your wording" and "Suggested wording" one after the other; three actions | Use → writing view with the proposal in the field. Edit → same, with the cursor in the field. Keep my wording → writing view with the original text. |
| Same | "Your wording is already clear. Nothing to change." in place of the proposal | Goes away on the next edit; entry point stays |
| Error / timeout | "We could not suggest a wording now. Your text is unchanged." + "Try again"; "Add" active | Try again → Loading; or just add |
| Unavailable | "Phrasing help is not available right now. You can add your answer as it is."; no retry; entry point hidden until the sheet is reopened | Add |

"Same" = the returned text equals the draft after trimming and ignoring case, spacing and end punctuation. "Unavailable" = offline, not signed in, rate limit (429), or a second failure in a row.

Role: Participant, task: add an answer with phrasing help (5 steps; 3 without help)
1. Question, Answers tab — tap "+ Add an answer".
2. AddAnswerSheet — write the answer.
3. Tap "Help me phrase it"; wait.
4. Proposal — tap "Use this wording" (or Edit, or Keep my wording).
5. Tap "Add".

Edge cases:
- Empty or under the minimum: entry point inactive; no call.
- Very short but valid text (for example two words): the call is made; the usual result is "Same".
- AI returns the same text: "Same" state. No before/after of two identical texts.
- The draft holds several ideas: the proposal must keep them all; splitting stays the job of the split check at submit.
- The participant uses the proposal, then asks again: allowed; "Your wording" is always the current text.
- Host turns the setting off while the sheet is open: Idle → the entry point disappears. Loading → the request already sent finishes and its proposal is shown; no new request can start. Proposal → stays until the participant chooses. The draft is never touched.
- Host turns it on mid-session: the entry point appears.
- Sheet closed during Loading: the result is dropped.

## 7. Screen / component inventory
| Piece | Path | Change | States to cover |
|---|---|---|---|
| Stakeholders block (new, shared) | new, next to `askQuestion/` or under `addStatement/` | Build. Used by both question sheets. Reuses `resolveInheritedStakeholders`, `InheritanceSwitch` wording. | nothing above (2 choices, none chosen) · known + number · open · inherited · override · hidden (A1) |
| Ask a question sheet | `home/askQuestion/AskQuestionSheet.tsx`, `useAskInSpace.ts` | Add the block; write per A3 | + partial error keeps the number |
| Add sheet, intent question | `addStatement/AddStatementSheet.tsx`, `useCreateStatementFlow.ts` | Add the block; carry the number into create | hidden for answer, group, `storeTemp` |
| Creation write | `controllers/db/statements/createStatementWithSubscription.ts` | Accept and store `evaluationSettings.targetPopulation` | — |
| Phrasing help block (new, shared) | new, under `addStatement/` | Build, with its own small hook beside `useCreateStatementFlow` (draft step only) | the 8 states above |
| Add an answer sheet | `questionScreen/AddAnswerSheet.tsx` | Mount the block in the writing view | — |
| Add sheet, intent answer | `addStatement/AddStatementSheet.tsx` | Mount the same block | — |
| Client service | `src/services/suggestionImprovement.ts` | Use it; shorter timeout; tell "error" from "unavailable"; send the question as context | — |
| Server | `functions/src/fn_improveSuggestion.ts`, `services/ai-service.ts` | Add a phrasing mode with Tal's rules (finding 6). Existing callers (Join, Sign) keep their modes. | — |
| Setting reader | new helper (shared-types or `src/helpers`) | `enableAIImprovement !== false` | — |
| Settings toggle | `settings/components/advancedSettings/AISettings.tsx`, subsection "When people submit" (shown in Host → AI and in the legacy settings form) | Add the toggle first in the list; shows on when the field is absent | question only |
| i18n | `packages/shared-i18n/src/languages/{en,he,ar,de,es,fa,nl}.json` | Add `ask.stakeholders.*` (5 keys) and `phrasing.*` (13 keys); optionally edit `host.aiDesc` | — |

## 8. Findability
No lists are added. The number is found again under Host → People → Stakeholders, by the same name. The toggle is found under Host → AI, by the same name as the participant's feature ("Phrasing help").

## 9. Open questions and assumptions

Needs Tal:
1. **What the number counts.** The spec keeps the existing meaning: everyone the decision concerns, including people who will not take part. Tal's brief said "who is expected to take part". If he means attendance, the lead question and helper change, and so do the existing hints in People and MC. One meaning has to hold in all three places.
2. **A question for the open public inside a space that has a number** cannot be expressed today (absent = inherit). The spec lives with it (A4). If Tal wants that choice, it needs a stored "open" value and a change in `resolveStakeholderCount`, in a separate lane.

Assumptions (the spec changes if they are wrong):
- With "New space", the number belongs to the space (A3). If Tal prefers it always on the question, A3 becomes one rule and the "second question" flow shows the two choices again.
- A member who is not a host is not asked (A1).
- Accept and Edit both put the proposal in the field; nothing in the help step publishes (B3). If Tal wants "Use this wording" to add the answer at once, it saves one tap and B3 is dropped.
- A request already sent when the host turns the setting off is allowed to finish.
- Existing questions get phrasing help at once, because absent = on. No migration.
- Not in this spec: a hint on the results or host screen when a question has few raters and no number (the situation that caused the 0.33). Worth a card of its own.

Existing defects seen, not fixed here: `people.stakeholders.hint` says "Used for confidence" (jargon); the UI says "מרחב" for a space in the sheets and "הקבוצה" in the inheritance labels; `CreateStatementModal` is a third, legacy creation path.

## 10. Handoff to UX
Fixed by this spec: the terms and keys in section 3; the placements in section 6; A1 to A7 and B1 to B6; the eight states of the phrasing block; that the stakeholders block never blocks the submit and has no preselected choice when nothing is inherited; that the proposal shows the participant's wording before the suggested one; RTL and Hebrew first.

Yours to decide: how the two choices and the number field are drawn and how little room the block takes on a phone; whether the block is open or folded when a value is inherited; the form of the entry point and where exactly it sits relative to the "Add" button; how before and after are shown on a narrow screen; whether "Use" and "Edit" are two buttons or one button plus the editable field; loading treatment; whether a one-line note says the text is sent to AI only on tap.
