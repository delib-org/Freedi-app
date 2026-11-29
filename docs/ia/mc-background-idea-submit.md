# MC: Add an answer in the background — IA spec

Status: agreed 2026-11-29 (Tal answered the four open questions, see section 9)
Date: 2026-11-29
Supersedes: the in-modal wait of `SolutionPromptModal` (loader, split preview, similar screen, success screen)

Evidence level of the author: read the code (`SolutionPromptModal`, `SimilarSolutions`, `MultiSuggestionPreview`, `SuccessMessage`, `EnhancedLoader`, `SwipeInterface`, `SolutionFeedClient`, `Toast`). Nothing was run in a browser.

Tal's decisions this spec builds on: the participant always returns to rating right after pressing submit; all processing runs in the browser, no server queue; any choice comes later and never stops rating; refusals come later, with "Edit" where the text can be fixed; an answer lost on tab close during the wait is an accepted risk.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Participant (phone, often Hebrew, no training) | Write an answer and go straight back to rating | A loader, "moderation", "merge target", "split detection", "pending", any percentage of similarity work in progress |
| Survey admin | Nothing changes. `autoSplitMultiSuggestions`, `autoMergeSimilar`, `suggestionMode`, limits keep their meaning | n/a |

## 2. Object model
One new object: the **pending answer**. It is the participant's text from the moment they press submit until it is added or refused. It lives in browser memory only, is never written to Firestore, and is gone on reload.

- Question 1 — 0..n pending answers per participant. Each has: id, questionId, question number, the text as written, status, and (when relevant) the choice or the refusal reason.
- Mapping onto the Statement tree: a pending answer is not a Statement. When added it becomes one or more `option` Statements with `parentId = questionId` (split gives several), or it is merged into an existing option. From then on it is an ordinary answer (it appears in `/my-suggestions`).
- Each pending answer shows on screen as at most one **answer notice** at a time.

Statuses (code value → what the participant sees):

| Status | Meaning | Participant sees | Leaves by |
|---|---|---|---|
| `checking` | `/prepare` is running | Quiet line "Checking your answer…" | result of prepare |
| `needsChoice` (`split` or `similar`) | Result is ready and the admin did not automate it | Answer notice with one action, "Choose" | participant chooses, or presses Edit |
| `saving` | `/submit` and/or `/merge` running | Same quiet line as `checking` | server reply |
| `added` (end) | Saved: new, merged, or split into several | Toast, then nothing | auto |
| `notAdded` (end) | Refused or failed | Answer notice with the reason; stays until dismissed or acted on | Edit, Try again, or Close |

Transitions: `checking → needsChoice | saving | notAdded`; `needsChoice(split) → needsChoice(similar) | saving`; `needsChoice(similar) → saving`; `saving → added | notAdded`; `notAdded → checking` (Try again) or removed (Edit resubmits as a new pending answer; Close).

`checking` and `saving` are one state to the participant. They never see two phases.

## 3. Labels
The concept is **answer** (תשובה), as in the existing `mc.answer*` keys and `en.json` (which already renders "Your idea" as "Your answer"). The brief says "idea"; this spec does not add a second word. In this flow retire: idea, solution, suggestion, proposal, option.

| Concept | EN label | HE label | i18n key | Code type |
|---|---|---|---|---|
| Pending answer (never shown as a word) | n/a | n/a | n/a | `PendingAnswer`, `PendingAnswerStatus` |
| Confirmation toast | Got it. Keep rating while we check your answer. | קיבלנו. אפשר להמשיך לדרג בזמן שבודקים את התשובה. | `mc.pendingAnswer.received` | |
| Quiet line, one | Checking your answer… | בודקים את התשובה שלך… | `mc.pendingAnswer.checking` | |
| Quiet line, several | Checking {{count}} answers… | בודקים {{count}} תשובות… | `mc.pendingAnswer.checkingMany` | |
| Question tag on a notice from another question | Question {{number}} | שאלה {{number}} | `mc.pendingAnswer.questionTag` | |
| Split choice, notice title | We found {{count}} answers in your text | מצאנו {{count}} תשובות בטקסט שלך | `mc.pendingAnswer.splitTitle` | `PendingAnswerChoice = 'split'` |
| Similar choice, notice title | A similar answer already exists | כבר יש תשובה דומה | `mc.pendingAnswer.similarTitle` | `PendingAnswerChoice = 'similar'` |
| Open the choice | Choose | לבחירה (?) | `mc.pendingAnswer.choose` | |
| Split choice, option 1 | Split into {{count}} answers | לפצל ל-{{count}} תשובות | `mc.pendingAnswer.split` | |
| Split choice, option 2 | Keep as one answer | להשאיר כתשובה אחת | `mc.pendingAnswer.keepAsOne` | |
| Similar choice, option 1 | Merge with this answer | למזג עם התשובה הזו | `mc.pendingAnswer.merge` | |
| Similar choice, option 2 | Add mine as new | להוסיף את שלי כתשובה חדשה | `mc.pendingAnswer.addAsNew` | |
| Result: added | Your answer was added | התשובה שלך נוספה | `mc.pendingAnswer.added` | `PendingAnswerResult` |
| Result: merged | Your answer was merged with a similar one | התשובה שלך מוזגה עם תשובה דומה | `mc.pendingAnswer.merged` | |
| Result: split | {{count}} answers were added | נוספו {{count}} תשובות | `mc.pendingAnswer.addedMany` | |
| Result: part of a split failed | {{added}} of {{total}} answers were added | נוספו {{added}} מתוך {{total}} תשובות | `mc.pendingAnswer.addedSome` | |
| Refusal, notice title | Your answer was not added | התשובה שלך לא נוספה | `mc.pendingAnswer.notAdded` | `PendingAnswerRefusal` |
| Reason: moderation | existing category messages from `moderationMessageKey()` | existing | existing | `'moderation'` |
| Reason: too short | Please write at least {{count}} words | צריך לכתוב לפחות {{count}} מילים | `mc.pendingAnswer.reasonMinWords` | `'minWords'` |
| Reason: limit | You already added the most answers allowed for this question | כבר הוספת את מספר התשובות המותר לשאלה הזו | `mc.pendingAnswer.reasonLimit` | `'limit'` |
| Reason: adding closed | New answers are closed for this question | אי אפשר להוסיף תשובות חדשות לשאלה הזו | `mc.pendingAnswer.reasonAddDisabled` | `'addDisabled'` |
| Reason: network | We could not send your answer. Check your connection. | לא הצלחנו לשלוח את התשובה. כדאי לבדוק את החיבור. | `mc.pendingAnswer.reasonNetwork` | `'network'` |
| Fix the text | Edit | עריכה | existing `Edit` | |
| Resend | Try again | לנסות שוב (?) | `mc.pendingAnswer.tryAgain` | |
| Dismiss | Close | סגור | existing `Close` | |

All new keys go into every file in `packages/shared-i18n/src/languages/` (ar, de, en, es, fa, he, nl). No route segment changes.

Strings this flow stops using (do not delete the keys, other screens may use them): the `EnhancedLoader` stage messages, `Submitting...`, `Multiple Ideas Detected`, `Submit Original As-Is`, `Your solution added!`, `Your idea was merged!`, `Great minds think alike!`, `Proposal Submitted!`, `ERROR_MESSAGES.LIMIT_REACHED` ("solutions"), `ERROR_MESSAGES.ADD_DISABLED` ("options").

## 4. Hierarchy (participant)
0 Question screen (`/s/[surveyId]/q/[index]` or `/q/[statementId]`): rate answers
1   Add an answer (modal): write, submit, closes at once
1   Answer notices (a layer on every participant screen, not a page)
2     Choose: split or keep as one (opened from a notice)
2     Choose: merge or add as new (opened from a notice)

Depth 2. The notices layer is the single place where everything about pending answers appears. It belongs to the participant's session, not to one question.

## 5. Navigation model
- Global: none added. The notices layer and the quiet line sit above the question route, so they survive moving between questions and reaching `/s/[surveyId]/complete`. (Today `ToastProvider` is mounted inside `SolutionFeedClient`; the store and the layer must be mounted higher.)
- Local: a notice has one main action. `needsChoice` → "Choose". `notAdded` → "Edit" (moderation, too short), "Try again" (network), "Close" only (limit, adding closed).
- Contextual: a notice always quotes the start of the participant's own text. When it belongs to a question other than the one on screen it also carries "Question {{number}}".
- Choosing from another question: the choice screen opens where the participant is. It does not navigate back to the original question. Closing it without choosing returns to the same card, and the notice stays.
- Edit: opens the Add an answer modal for the answer's own question, filled with the original text and the reason shown in the modal's existing error line. Submitting creates a new pending answer and removes the old notice. Cancelling the modal keeps the notice. "Back to Edit" inside both choice screens is this same Edit.
- Back paths: every choice screen and the modal close back to the screen underneath. No screen is a dead end.
- Deep links: none. Pending answers do not survive a reload, so nothing is addressable.

Rules that are part of the structure:
1. **Pending unlocks rating.** For `requiresSolution`, pressing submit counts as "has answered" for that question at once. A later `notAdded` does not lock rating again; the notice offers Edit. After a reload the server decides as today.
2. **Order.** Pending answers are processed one at a time, in the order submitted (the per-user limit is counted per request, parallel saves would race it). The participant may open the modal and submit again while others are pending. Pending answers count toward the participant's answer count for the limit shown in the UI.
3. **Split and similar together.** One pending answer raises at most two choices, one after the other, never two notices at once:
   - split on auto, or the participant chooses "Split": each piece is merged automatically when `autoMergeSimilar` is on, otherwise added as new. Pieces never ask a similar question (same as today), so a split never produces a pile of notices.
   - participant chooses "Keep as one" and a similar answer exists: `autoMergeSimilar` on → merged; off → the notice changes to the similar choice.
   - auto-split whose pieces would be refused (too short) falls back to the split choice, as today.
   - a merge refused by the server's same-idea check is added as new, silently, as today.
4. **Results never move the cards.** A result arriving while the participant rates does not reload or reorder the cards in front of them. The batch refresh that follows adding an answer runs when the modal closes, not when the result arrives.
5. **Leaving the page.** While any pending answer is `checking`, `saving` or `needsChoice`, a `beforeunload` warning is active. It is off when only `added` or `notAdded` remain. The browser shows its own wording; no label of ours. Some mobile browsers ignore it; that is inside the accepted risk.
6. **Success is short-lived, problems stay.** `added` is a toast that leaves by itself. `needsChoice` and `notAdded` stay until the participant acts.

## 6. Task flows
Participant, add an answer, no choice needed (2 steps, was 2 steps plus about 12 s of waiting)
1. Question screen — press "Add an answer" (or the modal opens by itself when `requiresSolution`)
2. Modal — write, press submit. Modal closes, toast "Got it…", rating continues. Later: toast "Your answer was added".

Participant, answer a choice (2 steps, at a time they pick)
1. Any participant screen — press "Choose" on the notice
2. Choice screen — pick one option. Screen closes, rating continues. A second choice (rule 3) arrives as the same notice, changed.

Participant, fix a refused answer (3 steps)
1. Any participant screen — press "Edit" on the notice
2. Modal — change the text
3. Modal — press submit. Back to rating.

## 7. Screen inventory
| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| Add an answer (modal) | over the question | Take the text | empty field, submit disabled | none: it closes on submit | client checks only (length, words), as today | not mounted when adding is blocked | closes, confirmation toast |
| Answer notices (layer) | over all participant routes | Show what needs the participant, per pending answer | nothing shown | quiet line "Checking…" | `notAdded` notice with reason | `notAdded` with "New answers are closed…" , Close only | `added` toast |
| Choose: split | opened from a notice | Split or keep as one (pieces stay editable and removable as today) | n/a | none: closes on choice, status `saving` | failure arrives later as `notAdded` | same | closes |
| Choose: similar | opened from a notice | Merge or add as new | n/a | same | same | same | closes |

Removed from the flow: the loader screen (`EnhancedLoader`) and the success screen (`SuccessMessage`).

## 8. Findability
The list of notices is short by construction: success leaves by itself and the per-user limit caps how many answers exist. Notices are ordered oldest first (the order they were submitted) and each quotes its text, so two are told apart without search. If more than fits, the layer must not cover the rating card; how it collapses is a UX decision.

## 9. Open questions and assumptions
Questions for Tal:
1. **Word.** The spec says "answer" (the current MC word). The brief says "idea". Confirm "answer", or decide to rename MC as a whole in a separate pass.
2. **A choice the participant ignores.** As written, nothing is saved without the choice and it is lost when the tab closes. Recommended alternative: when the participant finishes the survey with a choice still open, add the text as written, as one new answer. Which one?
3. **Failed answer and `requiresSolution`.** Rule 1 lets a participant keep rating even if their only answer was refused. Acceptable?
4. **No cancel.** After submit there is no "undo" while checking. Wanted?

Assumptions: pieces of a split never ask about similar answers (today's behaviour, kept); pending answers are memory only (no `localStorage`), so a reload loses them exactly like a closed tab; the legacy two-call path (`detect-multi` + `check-similar`) feeds the same statuses.

**Decisions (Tal, 2026-11-29):**
1. The word is **"answer"** (matches MC's existing `mc.answer*` labels).
2. **An ignored choice is saved as written:** when the participant leaves the question, finishes the survey (`/complete`), or the page is about to unload with a `needsChoice` answer open, the text is added as one new answer (no split, no merge). Nothing is lost by not choosing.
3. **A refused answer under `requiresSolution` does not lock rating again**; the notice with "Edit" is enough.
4. **No cancel/undo** while an answer is being checked.

## 10. Handoff to UX
Fixed by this spec: the object and its five statuses; one notice per pending answer; toast for confirmation and success, lasting notice for choices and refusals; labels and keys in section 3; the six rules in section 5; choice screens open in place and reuse the content of `MultiSuggestionPreview` and `SimilarSolutions`; types `PendingAnswer*` live in the MC app (client state, never stored, so not in `delib-npm`).

Yours to decide: where the notices layer and the quiet line sit so they never cover the swipe card or the rating buttons, in RTL and on a small phone; whether a choice opens as a sheet or in the existing modal; how several notices stack or collapse; whether the three `suggestionMode` layouts of `SimilarSolutions` survive or become one; how long the success toast stays; screen-reader announcement of notices that arrive on their own (ask accessibility-expert).
