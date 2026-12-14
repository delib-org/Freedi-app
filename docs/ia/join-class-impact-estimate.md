# join-class: Impact estimate on proposals — IA spec

Status: draft, for Tal's approval
Date: 2026-12-14
Product spec: "Impact estimate on Class proposals" (agreed with Tal 2026-12-14). Its decisions are fixed here, not reopened.
Related: `join-class-proposals-flow.md` (W4, R1), `join-class-teacher-console.md` ("מה כתבו"), `join-class-lesson-settings.md`, `join-class-no-device.md`.

## In one paragraph

Every proposal sent in a lesson that has the feature on gets **one short line**, "הערכה", under its text: what would happen if it were carried out. The line is a first prediction to argue with, never a verdict. It has two kinds: **לפי המודל** (numbers from a model pack) and **השערה** (an AI guess, no model behind it). One link, **למה?**, opens an **explanation page**; from a model estimate that page links to a read-only **model page**. The author sees the line, the teacher sees it on every proposal, classmates see it on rating cards only if the teacher turns that on. Nothing shows before sending, while computing, or on failure.

## 1. Audiences

| Audience | One-line goal | Must never see |
|---|---|---|
| Author (student, 13-15, phone, Hebrew) | See what the proposal would do, and check why | Anything before sending; a spinner; an error; a table, formula or panel on the lesson screen |
| Classmate (rating) | Rate with the estimate in view, only if the teacher chose so | The line when the switch is off; the line at Vote; "your proposal" wording |
| Teacher (console) | Read each estimate, decide who sees it | The students' night look with no way back to her console |
| Projector (whole room) | Unchanged | The line (see §4.3) |
| Student without a device | Hears it from the teacher | — (no screen) |

## 2. Object model

| Object | What it is | Cardinality | States |
|---|---|---|---|
| Impact estimate | The system's comment on one proposal | 0..1 per proposal, for the proposal's **current text** | none · ready (kind `model` or `hypothesis`) · failed (teacher-only marker) |
| Kind | How it was made | exactly one per estimate | `model`: a mechanism card with formulas matched. `hypothesis`: no card, or a card without formulas |
| Estimate line | The compact view of an estimate | one per place the proposal is drawn | shown / not shown (§4) |
| Explanation page | The full view of one estimate | one per estimate | loading · ready · gone |
| Model pack | One topic's set of mechanism cards (first: "יוקר המחיה") | 0..1 per lesson | fixed data, read-only |
| Mechanism card | One mechanism in a pack | many per pack; 0..1 per estimate | with formulas / without |
| Model page | The read-only view of one mechanism card | one per card | loading · ready · gone |
| Lesson setting | On/off, pack, classmates switch | one per lesson | §8 |

Mapping onto the Statement tree: the proposal is an option under the challenge question, as today. **The estimate is not a Statement** and not a child in the tree. It is keyed by the proposal's `statementId` and carries the lesson id (`topParentId`). Reason: it must never be listed among options, rated, voted, replied to, counted in `replyCount` or exported as a contribution. It stores: kind, pack id, card id, model version, the restatement, the line's two sentences, the page blocks (title + body, already written out), and the proposal text it was computed for. The settings live on the lesson's main statement (`statementSettings.impactEstimate`).

Rule that replaces a "computing" state: **an estimate is shown only when its stored proposal text equals the proposal's text now.** After an edit the old line therefore disappears by itself and the new one appears when ready.

## 3. Labels

| Concept | HE | EN | i18n key | Route segment | Code name |
|---|---|---|---|---|---|
| Impact estimate (full name, teacher settings only) | הערכת השפעה | Impact estimate | `console.estimate.group` | — | `ImpactEstimate`, `statementSettings.impactEstimate` |
| Impact estimate (short, on the line and page title) | הערכה | Estimate | `estimate.label` | `estimate` | same |
| Kind: model | לפי המודל | From the model | `estimate.kind.model` | — | `ImpactEstimateKind = 'model'` |
| Kind: hypothesis | השערה | Hypothesis | `estimate.kind.hypothesis` | — | `'hypothesis'` |
| Estimate line | (no label of its own) | — | — | — | `EstimateLine` |
| Link to the explanation | למה? | Why? | `estimate.why` (+ `estimate.why_aria`) | — | — |
| Explanation page | הסבר להערכה | The estimate explained | `estimate.page.name` | `estimate/:proposalId` | `EstimatePage` |
| Model page | המודל המלא | The full model | `estimate.model.title` | `model/:packId/:cardId` | `ModelPage` |
| Model pack | מודל (in UI: "לפי איזה מודל") | Model | `console.estimate.pack` | `:packId` | `ModelPack` (`@freedi/simulation-model`) |
| Mechanism card | (no UI label; the page shows the card's own name) | — | — | `:cardId` | `MechanismCard` |
| Lesson setting | להציג הערכה לכל הצעה | Show an estimate on every proposal | `console.estimate.on` | — | `impactEstimate.enabled` |
| Classmates switch | כל הכיתה רואה את ההערכות בזמן הדירוג | The whole class sees the estimates while rating | `console.estimate.classmates` | — | `impactEstimate.showToClassmates` |
| No pack | בלי מודל, השערה בלבד | No model, hypothesis only | `console.estimate.pack_none` | — | `impactEstimate.packId = null` |

Synonym risks with existing Class words:

| Risk | Rule |
|---|---|
| "הערכה" also means *evaluation*; the code calls a rating `evaluation` (`evaluation.aria_label`) | In UI, rating stays **דירוג / מדרגים** only. In code never name this feature `evaluation`: always `impactEstimate` / `estimate` |
| "השערה" (hypothesis) is one letter from "השער" (the gate: "עברה את השער") | Kept, as agreed. "השערה" appears only as the kind chip and in the page's first sentence, never next to gate words. Do not show the line on the gate board or projector |
| "מודל" vs "מודל שיעור / מערך" | Class says "משחק" and "מערך השיעור", never "מודל": no clash. Do not use "מודל" for anything else |
| "הסבר" vs "הקדמה" (the lesson's introduction) | "הסבר" is only this page |
| "חברים" (mock-up) for classmates | Class says "הכיתה" and "השולחן". Use "הכיתה" (§12) |
| Full name vs short name | Students only ever see "הערכה". "הערכת השפעה" appears only in the teacher's settings and status line |

## 4. Who sees what

### 4.1 By place

| Place (component) | Author | Classmate | Teacher |
|---|---|---|---|
| Proposals, Write: my sent proposal (`WritePanel`, W4) | Line | — | — |
| Own-proposal cards (`ownProposalCards`: plenum, All proposals, several proposals) | Line | — | — |
| Proposals, Rate (`RatedList`) | — (own items are not listed) | Line if the switch is on | — |
| All proposals (`allProposalsParts` board cards) | — | Line if the switch is on | — |
| Vote (`VoteList`), Summary, Decision | No line | No line | — |
| Replies sheet (`RepliesSheet`) | No line | No line | — |
| Console "מה כתבו" (`ProposalBlock`) | — | — | Line on every proposal, always |
| Console table cards, table sheet, act-for sheet, "student screen" sample | — | — | No line |
| Projector (all steps) | No line | No line | No line |

Vote has no line: the ballot card is one tap target, a link inside it would be a second target in the first, and the class has already read the estimates while rating.

### 4.2 By state

| State | Author | Classmate (switch on) | Teacher console |
|---|---|---|---|
| Before sending (typing, pen, draft) | Nothing. Screen exactly as today | Nothing | Nothing |
| Sent, computing | Nothing | Nothing | Nothing |
| Ready, model | Line, chip "לפי המודל" | Same line | Same line |
| Ready, hypothesis | Line, chip "השערה" | Same line | Same line |
| Failed or timed out | Nothing, never an error | Nothing | One quiet note (`console.estimate.failed`) in the line's place |
| Author is changing the text in the box (not saved) | Line hidden: it describes the sent text, not the box | Old line stays (the sent text is unchanged) | Old line stays |
| Edit saved, recomputing | Nothing until the new one is ready (rule in §2) | Nothing | Nothing |
| Proposal hidden by the teacher | No line. Only the existing "hidden" note | Card is not listed (as today) | Line stays, greyed with the block |
| Feature off | Nothing anywhere. Stored estimates are kept and return if it is turned on again | Nothing | Nothing; the status line is gone |
| Classmates switch off | Line | Nothing | Line |
| Proposal entered by the teacher for a student without a device | No screen. The teacher reads it out if she wants | As any proposal | Line, beside "הוזן על ידי המורה" |

### 4.3 Projector: no line (recommended, default)

1. The projector lists the leading proposals for the whole room. An estimate there reads as the system's ruling on the ranking, which the feature must never be.
2. Nobody can follow "למה?" on a projector, so the claim would stand unexplained.
3. It would override the classmates switch: the room would see what the teacher chose not to show.

## 5. Where the line sits

The line is one block: **"הערכה" + kind**, then **up to two sentences**, then **"למה?"** at the end of the text. Same order everywhere.

| Component | Position | Notes for the builder |
|---|---|---|
| `TextCard` | NEW optional slot `note`, after `text-card__body`, before `text-card__faces` and `text-card__replies` | Used by `ownProposalCards`, `RatedList`, `allProposalsParts` |
| `WritePanel` (edit mode, my sent proposal) | Directly under the `WriteBox` (after its "נשלח" line), above `ReplyEntry` and `PushAsk` | Shown only when the box is in state `sent` (not dirty). Not in `pen` mode |
| `ProposalBlock` | Inside `proposal-block__parent`: after `proposal-block__text`, before the meta row and `HideControl` | The failed note takes the same slot |

Limits (phone, 360px wide):

| Rule | Value |
|---|---|
| Sentences on the line | At most two; each at most 80 characters (the server trims to this; longer detail belongs on the page) |
| "למה?" | Part of the text, never a separate row or button |
| Must stay on the first screen at Write (W4), with a proposal of up to 120 characters | The "נשלח" status, the proposal text, the line, "תגובות", and the next line ("מחכים ל: ...") |
| Must stay on one screen with their card (text up to 280 characters) | The five faces of a rating card: text, line and faces fit one 360x640 view |
| Never moved | The pinned action at the bottom of the student frame; the header |
| Never under a finger | On rating cards the line is taken when the list is drawn or refreshed (the same moment `RatedList` re-sorts). It is never inserted into a card already on screen. On the author's own card it may appear live |

## 6. Hierarchy

Role: student (home = the lesson, `/m/:mid`)
0 Lesson (current step)
1   Explanation page (`/m/:mid/estimate/:proposalId`)
2     Model page (`/m/:mid/model/:packId/:cardId`), model estimates only

Role: teacher (home = `/t`; working home in a lesson = the console)
0 My lessons (`/t`)
1   Game / plan
2     Console (`/t/:mid`), view "מה כתבו"
2     Console settings › הערכת השפעה
3       Explanation page (`/t/:mid/estimate/:proposalId`)
4         Model page (`/t/:mid/model/:packId/:cardId`)

The teacher's model page is depth 4 from `/t` (2 from the console). Accepted: it is a read-only leaf, the home chip is on every teacher screen, and only the expert audience goes there.

## 7. Navigation model

### 7.1 Routes (the brief's routes, corrected)

The brief put both pages under `/t/:mid/...`. That clashes with the route table: every `/t/*` route goes through `teacherRoute` (Google sign-in), and students are anonymous, so a student following "למה?" would land on `/login`. Each page therefore has two routes, one per surface. `surfaceOf` already gives the right look from the first segment, so no surface code changes.

| Route | Who | Surface / look | Guard |
|---|---|---|---|
| `/m/:mid/estimate/:proposalId` | Student | `student` (night, or the lesson's solid look) | Lesson loaded as in `MainHub`; viewer may see this line (§7.3) |
| `/m/:mid/model/:packId/:cardId?from=:proposalId` | Student | `student` | Same lesson check |
| `/t/:mid/estimate/:proposalId` | Teacher | `teacher` (Mulberry) | `teacherRoute` + the lesson is hers (`NotYourLesson` otherwise) |
| `/t/:mid/model/:packId/:cardId?from=:proposalId` | Teacher | `teacher` | Same |

No clash with existing patterns: `/t/:mid/plan`, `/registration`, `/table/:n`, `/screen` (the only projector route) and `/t/plans/:planId/games/:gameId` (third segment is `games`, not `model`). `/m/:mid` stays the lesson; today any longer `/m/...` path falls to the front door, so the two student routes are new entries, placed before the default.

One page component per page, mounted on both routes; the links it draws keep the surface (`/m` links on `/m`, `/t` links on `/t`). In the console "למה?" always points to `/t/...`. The lesson's teacher who opens an `/m/.../estimate/...` link is sent to the `/t` twin, as `MainHub` already sends her to the console.

### 7.2 Back paths

| From | Back control | Goes to |
|---|---|---|
| Student explanation page | "חזרה לשיעור" (`estimate.back_lesson`), first on the page | `/m/:mid`: the lesson's current step. The screen must be as it was left: same cards, same order, same scroll, focus on the "למה?" that was followed |
| Student model page | "חזרה להסבר" (`estimate.model.back`) | `/m/:mid/estimate/:from`; with no `from`: "חזרה לשיעור" to `/m/:mid` |
| Teacher explanation page | `TeacherBackBar`: home chip + "‹ מה כתבו" (`console.texts`) | `/t/:mid?view=texts`, scrolled to that proposal |
| Teacher model page | `TeacherBackBar`: home chip + "‹ הסבר להערכה" | `/t/:mid/estimate/:from`; with no `from`: "‹ מה כתבו" |

The browser's back button does the same. No page here is a dead end.

Leaving the lesson screen must not cost the student their place: today `MainHub` and the step screens re-init on return, and All proposals would draw a new batch. Requirement for the builder: the return restores the same board. How (keep the stage mounted, or keep the board) is theirs.

If the teacher moves the lesson to another step while a student is on either page, the student's page returns to the lesson by itself: every phone follows the lesson's step, as everywhere in Class. A change inside the table (Talk, Write, Rate) does not pull the reader back.

### 7.3 Deep links and missing things

| Case | Result |
|---|---|
| Student link, viewer is the author | Page |
| Student link, viewer is a classmate in the lesson, switch on | Page |
| Student link, classmate with the switch off, or someone not in the lesson | Replace with `/m/:mid` (the lesson's normal door: name gate, "not a lesson", and so on). No message about the estimate |
| Student link, unknown lesson | Existing `MainHub` screens |
| Teacher link, not signed in | `/login?next=...` (existing) |
| Teacher link, not her lesson | `NotYourLesson` (existing) |
| Estimate does not exist: never made, failed, being recomputed, proposal hidden or deleted, feature off | Page state **gone**: "אין כרגע הערכה להצעה הזו." + the back control. Not an error look |
| Estimate replaced while the page is open (the author saved an edit) | The page shows the new one when ready; until then, gone |
| Model page: unknown pack or card | "לא מצאנו את המודל הזה." + back |

## 8. The teacher's settings

Home: the console's settings popover (`ConsoleSettings`, "חל רק על השיעור הזה"), a NEW group **הערכת השפעה** (`ConsoleEstimateSettings`) between "השולחנות" and the look. It is a lesson setting, reachable from the moment the lesson exists (the waiting step), so "before the lesson" needs no other screen.

| # | Control | Label | Help line | Default | When the feature is off |
|---|---|---|---|---|---|
| 1 | Switch | להציג הערכה לכל הצעה | הערכה קצרה של בינה מלאכותית: מה יקרה אם יבצעו את ההצעה. רק מי שכתב את ההצעה רואה אותה, וגם אתם. · חל על הצעות שנשלחות או נערכות מעכשיו. | Off | — |
| 2 | Select | לפי איזה מודל: **יוקר המחיה** / **בלי מודל, השערה בלבד** | הצעה שלא מתאימה למודל מקבלת השערה. | יוקר המחיה (open question 1) | Shown, disabled, value kept |
| 3 | Switch | כל הכיתה רואה את ההערכות בזמן הדירוג | כבוי: רק מי שכתב את ההצעה רואה את ההערכה שלה. | Off | Shown, disabled, value kept |

Pack names are pack content (Hebrew), listed from the packs that exist; "בלי מודל, השערה בלבד" is a fixed UI string and always the last option. The teacher cannot hide a single estimate and cannot edit a pack.

In "מה כתבו", when the feature is on, one read-only status line sits above the list: **"הערכת השפעה פועלת · יוקר המחיה"** + **שינוי** (existing `console.question_change`), which opens the popover on this group (`requestSettingsOpen`). No controls in the board itself.

## 9. The two pages

### 9.1 Explanation page: block order

Same order for both kinds. A block with nothing to say is left out, never shown empty. No formulas, no table.

| # | Block | Model estimate | Hypothesis |
|---|---|---|---|
| 0 | Back | חזרה לשיעור (student) / back bar (teacher) | same |
| 1 | Title (h1) + kind | הערכה · לפי המודל | הערכה · השערה |
| 2 | One framing sentence | זו הערכה ראשונה, לא תשובה סופית. אפשר לבדוק אותה ולהתווכח איתה. | זו השערה של בינה מלאכותית. עדיין אין מודל מאחוריה. אפשר לבדוק אותה ולהתווכח איתה. |
| 3 | The proposal as written (classmate and teacher only) | eyebrow "הצעה" (`proposal.title`) + the text | same |
| 4 | Restatement | "הבנתי שההצעה שלך היא:" (author) / "הבנתי שההצעה היא:" (others) + one sentence | same |
| 5 | Personal effect (h2 from the pack: "מה משפחה חוסכת") | The range as the one big figure + one sentence of reasoning | Direction in words; a rough range only with its assumption |
| 6 | Wide effect (h2 from the pack: the "many" title, or the "state" title for a `law` card) | One to three sentences | same |
| 7 | Who pays (h2 from the pack: "מי משלם") | One row per payer: who, and what it costs them | same |
| 8 | יש על זה ויכוח | — | Only when experts really disagree: the two estimates, side by side, no side taken |
| 9 | ההנחה המרכזית | One sentence | One sentence |
| 10 | מה ההערכה לא לוקחת בחשבון | One or two sentences | same |
| 11 | Link | למודל המלא | none |

Block titles 5 to 7 are content: they are stored with the estimate (from the pack's block titles). With no pack, the fixed fallback titles are used (`estimate.page.block.*`). One-minute rule: at most 11 short sentences on the page besides headings; the server keeps each body to three sentences.

### 9.2 Model page: sections

Read-only, one mechanism card. Reached only from block 11. Source names are plain text, no outside links.

| # | Section | Content |
|---|---|---|
| 0 | Back | חזרה להסבר / back bar |
| 1 | Title | The card's name (h1) · "מודל: {{pack}} · גרסה {{version}}" |
| 2 | הטענה | The claim; then "במילים פשוטות" + the plain sentence; then any flag sentence (`law`, `paper`, `late`) |
| 3 | איך מחשבים | The three formulas as text, each under its block title |
| 4 | המספרים שהמודל משתמש בהם | One record per parameter: what it is, value and unit, range (low עד high), source, status (יש מקור / מקור חלקי / הנחה שלנו / שנוי במחלוקת). The pack's constants follow, same shape |
| 5 | כמה אפשר לסמוך על זה | The card's two confidence labels (personal, wide) |
| 6 | מה המודל לא יודע | Known gaps, a list |
| 7 | מקרים מהעבר | Historical test cases, a list |

The model page shows the pack version of the estimate; if it differs from the version now loaded, the newer one is shown and the title line says so only by its number.

## 10. Task flows

Author reads the estimate and opens "למה?" (3 steps)
1. Write (W2): taps "שליחת ההצעה שלי". Screen is today's W4.
2. W4: a few seconds later the line appears under the sent proposal. Reads it.
3. Taps "למה?": explanation page. "חזרה לשיעור" returns to the lesson's current step.
(+1 optional: "למודל המלא", then "חזרה להסבר".)

Classmate, switch on (2 steps)
1. Rate (R1) or All proposals: reads a card: proposal, line, faces.
2. Taps a face. (Optional: "למה?", then "חזרה לשיעור": same cards, same place.)

Teacher turns the feature on before the lesson (3 steps)
1. Console (`/t/:mid`, any step from waiting): opens "הגדרות".
2. Group "הערכת השפעה": turns on "להציג הערכה לכל הצעה". The pack shows "יוקר המחיה"; she changes it only if the lesson is on another topic.
3. Optional: turns on "כל הכיתה רואה את ההערכות בזמן הדירוג". Closes the popover. Saved on change, as the other console settings.

Teacher reads an estimate in the console (2 steps)
1. Console: "מה כתבו". Each proposal block shows its line under the text.
2. Optional: "למה?": explanation page in her look. "‹ מה כתבו" returns to the same block.

## 11. Screen inventory

| Component | Fate |
|---|---|
| `components/EstimateLine.ts` | **NEW.** The line: label, kind, sentences, link. Props in, vnodes out; used on both surfaces |
| `views/estimate/EstimatePage.ts` | **NEW.** Explanation page, both routes. States: loading (skeleton) · ready · gone · no permission (redirect, §7.3) |
| `views/estimate/ModelPage.ts` | **NEW.** Model page, both routes. States: loading · ready · gone |
| `views/teacher/ConsoleEstimateSettings.ts` | **NEW.** The settings group (§8) |
| `lib/classroom/impactEstimate.ts` | **NEW.** The one rule "does this viewer see this line here" (§4) and the listener; nothing else decides visibility |
| `lib/locales/estimate/{he,en,ar,de,es,fa,nl}.ts` | **NEW.** The keys of §13, spread into each language file |
| `index.ts` | Four routes added (§7.1) |
| `TextCard.ts` | New optional `note` slot between body and faces |
| `ownProposalCards.ts` | Passes the line for each own proposal; none when `proposal.hide` |
| `WritePanel.ts` | Line under the sent box in edit mode, only in state `sent` |
| `RatedList.ts`, `allProposalsParts.ts` | Pass the line when the classmates switch is on; taken at list refresh |
| `TableFlow.ts` | Its existing polite live region also says the arrival sentence, once |
| `ProposalBlock.ts` | Line, or the failed note, after the text |
| `WhatTheyWrote.ts` | Status line with "שינוי" above the list when the feature is on |
| `ConsoleSettings.ts` | Mounts the new group |
| `MainHub.ts` / `StudentStage.ts` | Return from a page restores the screen (§7.2); follow the lesson step while on a page |
| `surface.ts`, `surfaceRoutes.ts` | Unchanged |
| `VoteList.ts`, `VoteScreen.ts`, `SummaryScreen.ts`, `RepliesSheet.ts`, `TableCard.ts`, `TableSheet.ts`, act-for sheet, all projector stages | Unchanged: no line |
| Plan / game screen (`PlanPartTalk` and others) | Unchanged in this version (open question 4) |

## 12. Differences from the mock-up

| # | Mock-up | This spec | Why |
|---|---|---|---|
| 1 | The settings are live checkboxes in the console board, above "מה כתבו" | They live in the settings popover; the board has a read-only status line + "שינוי" | A setting in the content view is a second home for settings, and is on screen all lesson |
| 2 | No way to pick the pack; "מודל: יוקר המחיה, גרסה 0.1" is fixed text | A select with "בלי מודל, השערה בלבד"; the version shows on the model page only | The agreed spec has three settings; a version number means nothing in the console |
| 3 | "פועלת בשיעור הזה" | "להציג הערכה לכל הצעה" | The popover already says "חל רק על השיעור הזה"; the label should say what the switch does |
| 4 | "גם החברים רואים בזמן הדירוג" | "כל הכיתה רואה את ההערכות בזמן הדירוג" | "גם" leans on a sentence that is not beside it; Class says "הכיתה", not "החברים" |
| 5 | The author's sent proposal at Write is a read-only card with "עריכה" | In the code it is the write box in state "נשלח" (`WritePanel`, edit mode); the line goes under that box. The card form is right for `ownProposalCards` | The spec follows the screen that exists; no new card or button is added |
| 6 | The classmate's "למה?" opens the same page, which says "ההצעה שלך" | Two wordings (author / others), and others also see the proposal text | "Your proposal" is false for a classmate and for the teacher |
| 7 | The teacher's "למה?" opens the night-look page with "חזרה לשיעור" | A teacher route in her look with the back bar to "מה כתבו" | She must not land in the students' look, and "the lesson" is not where she came from |
| 8 | Headings "מה משפחה חוסכת", "אם חצי מהמשפחות יעשו זאת" read as fixed UI | They are pack content, stored with the estimate | The engine is for any topic; fixed UI may not say "family" or "half" |
| 9 | The line says "אם רבים יעשו זאת", the page says "אם חצי מהמשפחות" | Kept, both from the pack | Flagged only: two wordings for one assumption. The pack author should check they agree |
| 10 | No hypothesis page, no model page | Defined in §9 | Missing boards |
| 11 | Failed note: "התלמיד לא רואה דבר" | "החישוב לא הצליח, והתלמידים לא רואים דבר." | Gender-neutral plural, as the app writes |
| 12 | The teacher's block shows who, then "הסתרת ההצעה", then the text | The real `ProposalBlock` order is kept: label, text, line, meta, hide | No reorder of an existing block for this feature |
| 13 | The line can appear on a rating card at any moment | Taken at list refresh only | A line arriving under a finger moves the faces |

## 13. New i18n keys (HE / EN; the builder adds ar, de, es, fa, nl)

| Key | HE | EN |
|---|---|---|
| `estimate.label` | הערכה | Estimate |
| `estimate.kind.model` | לפי המודל | From the model |
| `estimate.kind.hypothesis` | השערה | Hypothesis |
| `estimate.why` | למה? | Why? |
| `estimate.why_aria` | למה? הסבר להערכה | Why? The estimate explained |
| `estimate.arrived` | נוספה הערכה להצעה שלכם | An estimate was added to your proposal |
| `estimate.back_lesson` | חזרה לשיעור | Back to the lesson |
| `estimate.page.name` | הסבר להערכה | The estimate explained |
| `estimate.page.intro_model` | זו הערכה ראשונה, לא תשובה סופית. אפשר לבדוק אותה ולהתווכח איתה. | This is a first estimate, not a final answer. You can check it and argue with it. |
| `estimate.page.intro_hypothesis` | זו השערה של בינה מלאכותית. עדיין אין מודל מאחוריה. אפשר לבדוק אותה ולהתווכח איתה. | This is an AI's hypothesis. There is no model behind it yet. You can check it and argue with it. |
| `estimate.page.understood_mine` | הבנתי שההצעה שלך היא: | I understood your proposal as: |
| `estimate.page.understood` | הבנתי שההצעה היא: | I understood the proposal as: |
| `estimate.page.block.personal` | מה זה משנה למי שעושה זאת | What it changes for those who do it |
| `estimate.page.block.collective` | אם רבים יעשו זאת | If many people do it |
| `estimate.page.block.collective_law` | אם המדינה תעשה זאת | If the state does it |
| `estimate.page.block.who_pays` | מי משלם | Who pays |
| `estimate.page.disputed` | יש על זה ויכוח | People disagree about this |
| `estimate.page.assumption` | ההנחה המרכזית | The main assumption |
| `estimate.page.gaps` | מה ההערכה לא לוקחת בחשבון | What the estimate leaves out |
| `estimate.page.to_model` | למודל המלא | The full model |
| `estimate.page.loading` | טוענים את ההסבר | Loading the explanation |
| `estimate.page.gone` | אין כרגע הערכה להצעה הזו. | There is no estimate for this proposal right now. |
| `estimate.model.title` | המודל המלא | The full model |
| `estimate.model.back` | חזרה להסבר | Back to the explanation |
| `estimate.model.pack_line` | מודל: {{pack}} · גרסה {{version}} | Model: {{pack}} · version {{version}} |
| `estimate.model.claim` | הטענה | The claim |
| `estimate.model.plain` | במילים פשוטות | In plain words |
| `estimate.model.formulas` | איך מחשבים | How it is calculated |
| `estimate.model.parameters` | המספרים שהמודל משתמש בהם | The numbers the model uses |
| `estimate.model.param.value` | ערך | Value |
| `estimate.model.param.range` | טווח: {{low}} עד {{high}} | Range: {{low}} to {{high}} |
| `estimate.model.param.source` | מקור | Source |
| `estimate.model.status.sourced` | יש מקור | Has a source |
| `estimate.model.status.partial` | מקור חלקי | Partly sourced |
| `estimate.model.status.assumption` | הנחה שלנו | Our assumption |
| `estimate.model.status.disputed` | שנוי במחלוקת | Disputed |
| `estimate.model.confidence` | כמה אפשר לסמוך על זה | How far to trust this |
| `estimate.model.gaps` | מה המודל לא יודע | What the model does not know |
| `estimate.model.tests` | מקרים מהעבר | Cases from the past |
| `estimate.model.flag.law` | רק המדינה יכולה לעשות זאת. | Only the state can do this. |
| `estimate.model.flag.paper` | החיסכון כאן הוא על הנייר בלבד. | The saving here is on paper only. |
| `estimate.model.flag.late` | היום לא משתנה דבר. ההשפעה מגיעה אחרי שנים. | Nothing changes today. The effect comes years later. |
| `estimate.model.gone` | לא מצאנו את המודל הזה. | We could not find this model. |
| `console.estimate.group` | הערכת השפעה | Impact estimate |
| `console.estimate.on` | להציג הערכה לכל הצעה | Show an estimate on every proposal |
| `console.estimate.help` | הערכה קצרה של בינה מלאכותית: מה יקרה אם יבצעו את ההצעה. רק מי שכתב את ההצעה רואה אותה, וגם אתם. | A short AI estimate of what would happen if the proposal were carried out. Only its writer sees it, and you. |
| `console.estimate.help_from_now` | חל על הצעות שנשלחות או נערכות מעכשיו. | Applies to proposals sent or edited from now on. |
| `console.estimate.pack` | לפי איזה מודל | Which model |
| `console.estimate.pack_none` | בלי מודל, השערה בלבד | No model, hypothesis only |
| `console.estimate.pack_help` | הצעה שלא מתאימה למודל מקבלת השערה. | A proposal that does not fit the model gets a hypothesis. |
| `console.estimate.classmates` | כל הכיתה רואה את ההערכות בזמן הדירוג | The whole class sees the estimates while rating |
| `console.estimate.classmates_help` | כבוי: רק מי שכתב את ההצעה רואה את ההערכה שלה. | Off: only the writer of a proposal sees its estimate. |
| `console.estimate.status` | הערכת השפעה פועלת · {{pack}} | Impact estimate is on · {{pack}} |
| `console.estimate.failed` | אין הערכה להצעה הזו. החישוב לא הצליח, והתלמידים לא רואים דבר. | No estimate for this proposal. The calculation failed, and students see nothing. |

Reused, unchanged: `proposal.title` (הצעה), `console.texts` (מה כתבו), `console.question_change` (שינוי), `teacher.back.to`. Estimate text, pack names, card names and block titles are content, Hebrew only, never keys. Hebrew rules hold for content too: no em dash or en dash, short sentences, plural address.

## 14. Accessibility (IA level)

| Topic | Rule |
|---|---|
| Reading order in a card | Proposal text, then "הערכה", the kind, the sentences, "למה?", then the card's controls (faces, replies, edit). DOM order equals this order |
| The line as a unit | One group named by label and kind together ("הערכה, לפי המודל"). The kind is always words, never colour alone |
| Link name | Accessible name "למה? הסבר להערכה" (`estimate.why_aria`); visible text "למה?". On a list of cards each link is also described by its card's proposal text, so a list of links is not five identical names |
| Arrival | Author only. One polite announcement (`estimate.arrived`) per estimate, through the live region that already exists in `TableFlow`; never assertive, never repeated on redraw or return, again once after a saved edit. No announcement on rating cards or in the console |
| Failure, computing | Silent |
| Pages | One h1; block titles are h2 in the order of §9. Focus goes to the h1 on entry (as the door screens do). The back control is first in the DOM. On return, focus goes to the link that was followed |
| Model page parameters | Each parameter is a labelled record (name, value, range, source, status), readable without column headers at phone width |
| Settings | Disabled controls stay in the reading order with their labels; each help line is tied to its control |

## 15. Findability

No new list. The line adds no filter or sort to "מה כתבו" or to the rating lists. The model page's parameter list is short (a card has a handful). The log of proposals that got a hypothesis is for the product owner and has no screen here.

## 16. Open questions and assumptions

| # | Question | Default taken here | If wrong |
|---|---|---|---|
| 1 | Which pack is preselected when she first turns the feature on? | "יוקר המחיה" while it is the only pack: an off-topic proposal just gets a hypothesis | With a second pack: no preselection, she must choose |
| 2 | Turned on mid-lesson: do proposals already sent get an estimate? | No. Only proposals sent or edited from then on; the help line says so | Add a backfill run and drop `help_from_now` |
| 3 | Student on a page when the teacher moves the lesson step | The page returns to the lesson by itself | Stay on the page; back lands on the new step |
| 4 | A default per game (plan screen), so she need not set it per lesson | Not in this version: console only | Add the same group to plan part 3 "עוד אפשרויות" and to the game snapshot copy |
| 5 | The teacher's failed note needs a stored failed marker; the product spec says "store nothing visible" | Store a marker only the teacher's console reads | Drop the note: the teacher then cannot tell "failed" from "still computing" |
| 6 | The line at Vote | No (§4.1) | Needs a redesign of the ballot card; separate spec |
| 7 | The author of a hidden proposal | Sees no line | Show it under the hidden note |
| 8 | "שלך" (singular) on the page, while the app addresses students in plural | Kept as agreed | "הבנתי שההצעה שלכם היא:" |
| 9 | Who may read an estimate, enforced by the data rules and not only by the screen | Assumed: with the switch off a classmate's phone cannot fetch others' estimates | Backend / security decision; the screens here do not change |

## 17. Handoff to UX

Fixed by this spec: the objects and their one name each; who sees the line, where and in which state; the line's content order and its slot in each component; the four routes, surfaces, back paths and guards; the block order and headings of both pages; the settings' home, labels, order and disabled rule; every key in §13; the accessibility rules in §14.

Yours to decide (ux-ui-architect, ui-design-system-architect): how the line is set apart from the proposal text inside a card; how the kind is drawn; the motion when the line appears on the author's card; the "gone" state's look; how the big figure in block 5 is drawn; the parameter record layout at phone and desktop width; the teacher (Mulberry) version of both pages; touch target of "למה?" (at least 44px) without breaking the sentence; the status line in "מה כתבו".
