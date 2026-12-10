# Sign: Research Mode — IA spec

Status: agreed (2026-12-03; section 11 overrides section 9)
Date: 2026-12-03
Supersedes: none (first Sign IA spec)

Scope: a per-document mode, default off. Off means zero change in Sign: no label, route, query or counter differs. All labels below apply only while the mode is on. Out of scope: probability as a dimension people rate, reviewer weighting, email sending (links and digest are later phases; section 5 reserves their entry points).

Method note: one screen family inside the existing document page. No new page, no new admin page.

## 1. Audiences

| Audience | One-line goal | Must never see |
|---|---|---|
| Researcher (5-20, signed in, has document access) | Agree on the wording of each paragraph by testing it with arguments and saying how much they want it | Two names for one thing; an evaluation presented as proof; a formula before the words |
| Document admin (owner or admin level) | Switch the mode on, see what blocks agreement, confirm a replacement | Model parameters before opening Advanced |
| Read-only viewer (viewer-level collaborator, viewer link) | Read where each wording stands and why | Any write control, admin tools, Accept |
| Guest (not signed in or anonymous) | Read if the document is public; sign in and come back to the same place | A dead-end alert; a composer that fails on submit |

Home for all four is the document page `/doc/{id}`. The admin's second home is `/doc/{id}/admin`, unchanged.

## 2. Object model

| Object | Statement mapping | Relations and lifecycle |
|---|---|---|
| Document | `StatementType.document`; flag in `signSettings` | has paragraphs. Mode: off / on. May be frozen |
| Paragraph | `statementType 'paragraph'`, `parentId` = document | has exactly 1 current wording, 0..n proposed, 0..n earlier |
| Current wording (the incumbent) | the paragraph's own text and id; no separate Statement | Current → Earlier |
| Proposed wording | `'option'`, `parentId` = paragraph (today's suggestion) | Proposed → Eligible → Current → Earlier; or Proposed → Deleted |
| Earlier wording | hidden `'paragraph'` version entry, plus the option it came from (`versionControl.promotedToVersion`) | read-only |
| Argument | `'evidence'` with `dialecticType` strengthen or critique. `parentId` = proposed wording, paragraph (= current wording) or argument | 0..n child arguments, any depth. Waiting → Examined; or Deleted |
| Examination | one person's Endorse or Reject of an argument | 0..1 per person per argument; not by its author; can change or withdraw |
| Evaluation | `evaluations` document, -1..1, on a wording | 0..1 per person per wording |
| Corroboration | derived from the argument tree only: C, 80% interval, amount of testing, waiting count | per wording, and internally per argument |
| Combined score | E x C if E > 0, else E | per wording; used to order and to decide the leader |
| Replacement status | derived per paragraph | No candidate / Blocked / Waiting out the period / Eligible / Done |
| Note | pre-existing comment on a paragraph or suggestion, and existing suggestion reasoning | read-only, unscored |

Rules fixed here:
- Evaluation and Corroboration never feed each other and never share a control, a label or a number. Only the combined score joins them.
- Argument polarity is relative to its parent, never to the root wording. A critique of a critique helps the wording.
- "Waiting" means no one has examined the argument. It moves no score; it pauses replacement.
- An argument or wording keeps its identity through a replacement. Argument history follows the text it was about, not the position.
- Headings, non-interactive paragraphs and images without text have no wordings view. Insertion points: see Q15.

Word state of a wording (exactly one; thresholds are Q1):

| State | EN | HE | Plain meaning |
|---|---|---|---|
| untested | Not yet tested | טרם נבחן | No examined argument. C=0.5 here is a starting point, not a finding |
| early | Barely tested | נבחן מעט | A little testing; too early to say |
| holding | Holding up | עומד במבחן | Tested, and the tests favour it |
| contested | Contested | שנוי במחלוקת | Tested, and the result is undecided. C=0.5 here is a finding |
| refuted | Refuted | הופרך | Tested, and the tests go clearly against it |

Flag, independent of state: **Wanted but not holding up** / **רצוי אך לא עומד במבחן**. It is shown ahead of the state words and as a document-level filter.

## 3. Labels

Keys live under `researchMode.*`, in all seven languages (ar de en es fa he nl). EN and HE here; the other five follow. Hebrew uses nouns or infinitives to stay gender neutral. (?) = native read-through owed.

### 3.1 Concepts

| Concept | EN label | HE label | i18n key | Route segment | Code type | Synonyms to retire (in this mode) |
|---|---|---|---|---|---|---|
| The mode | Research Mode | מצב מחקר | `researchMode.name` | none | `signSettings.researchMode` (?) | Research; Research discussion; Academic research |
| Any text a paragraph could have | Wording / Wordings | נוסח / נוסחים | `researchMode.wording`, `.wordings` | `?wording=` | `Statement` (option or paragraph) | Suggestion הצעה, Alternative חלופה, Version גרסה |
| The text now in the document | Current wording | הנוסח הנוכחי | `researchMode.currentWording` | `?wording={paragraphId}` | paragraph | Official רשמי, Current Version, Incumbent, Original Text |
| A candidate text | Proposed wording | נוסח מוצע | `researchMode.proposedWording` | `?wording={optionId}` | `Suggestion` (unchanged) | Suggestion, Alternative wording נוסח חלופי, Suggested Alternatives |
| A text that was current, or was dropped | Earlier wordings | נוסחים קודמים | `researchMode.earlierWordings` | same id, see 5 | version entry | Version history (stays for document versions only) |
| Action | Propose a wording | להציע נוסח | `researchMode.proposeWording` | none | POST suggestions | Suggest, Suggest Alternative, Add Your Suggestion |
| A reason for or against a parent | Argument / Arguments | טיעון / טיעונים | `researchMode.argument`, `.arguments` | `?argument=` | `evidence` + `dialecticType` (unchanged) | Evidence עדות/ראיה, Comment תגובה/הערה, Reply, Reasoning נימוק |
| Action | Add an argument | הוספת טיעון | `researchMode.addArgument` | none | | Reply, Comment, Post comment |
| Polarity + | Strengthen | חיזוק | `Strengthen` (existing, same value) | none | `strengthen` | Support, Corroborates |
| Polarity - | Critique | ביקורת | `Critique` (existing, same value) | none | `critique` | Challenge, Attack |
| Judging an argument | Examine | בחינה | `researchMode.examine` | none | examination | Vote, Review ביקורת, Rate |
| Valid | Valid (was Endorse argument) | טיעון תקף | `researchMode.endorse` | none | | Approve אישור, Agree, Like |
| Not valid | Not valid (was Reject argument) | טיעון לא תקף | `researchMode.reject` | none | | shared key `Reject` דחה |
| Not yet examined | Waiting to be examined | ממתין לבחינה | `researchMode.waiting` | `?show=waiting` | pending | Pending, Unreviewed |
| How much wanted | Evaluation | הערכה | `researchMode.evaluation` | none | `Evaluation` | Vote, Consensus, Approval, Rating דירוג |
| Evaluation choices | For / Against | בעד / נגד | `researchMode.for`, `.against` | none | +1 / -1 | Approve/Reject, Vote up/down |
| Which tests it survived | Corroboration | ביסוס | `researchMode.corroboration` | none | C | Confidence, Evidence score, Truth, Strength |
| Range | Likely range (80%) | טווח סביר (80%) | `researchMode.likelyRange` | none | 80% interval | Margin of error |
| How much testing | Amount of testing | היקף הבחינה | `researchMode.testing` | none | | Participation, Evaluators |
| Joined number | Combined score | ציון משולב | `researchMode.combinedScore` | none | RS | Consensus, Agreement, Score alone |
| Closure as seen by people | Replacing the current wording | החלפת הנוסח הנוכחי | `researchMode.replacement` | none | closure | Closure, Convergence, Decided, Accept |
| Candidate meets all conditions | Eligible to replace | עומד בתנאי ההחלפה | `researchMode.eligible` | none | | Winner, Accepted |
| Stability window | Waiting period | תקופת המתנה | `researchMode.waitingPeriod` | none | `stabilityWindow` | Deadline |
| Old comments | Notes (not scored) | הערות (ללא ניקוד) | `researchMode.notes` | none | comment | Comments תגובות, Arguments |
| A participant | Researcher | חוקר/ת (?) | `researchMode.researcher` | none | none (no new role) | Reviewer, Evaluator |

Why these picks:
- **Wording, not Suggestion.** The list contains the current text, which is not a suggestion. Suggestion/הצעה stays Sign's word when the mode is off; the two never appear together.
- **Argument, not Evidence or Comment.** The code type stays `evidence`. Comments become Notes so nobody thinks an old comment counts.
- **For/Against for wordings; Endorse/Reject for arguments.** Today Approve/Reject serves paragraphs and comments, Reject also signs off the whole document. Two different judgements cannot share a verb. Incumbent and proposed wordings get the same For/Against control. Off-mode keeps Approve/Reject. The document footer keeps its own Reject, so the argument answers are Valid / Not valid, inside a group named by the question (section 15).
- **HE avoids a trap**: ביקורת is both Critique and Sign's "review" (תור ביקורת, ביקורות ממתינות). In this mode ביקורת means Critique only; examining is always בחינה. `researchMode.waiting` must not reuse `Pending` or `Pending review`.
- **HE Endorse/Reject are predicates** (תקף / לא תקף), not קבלה/דחייה, because דחייה reads as "I do not want it".

### 3.2 Keeping "Research" distinguishable

| Thing | Where | Label | Rule |
|---|---|---|---|
| Research Mode | Sign settings, document | Research Mode / מצב מחקר | Never shortened to Research / מחקר |
| Consent and logging (`enableResearchLogging`, ResearchConsentBanner) | Sign, MC, main | Academic Research / מחקר אקדמי (`Academic Research`, unchanged) | Always "academic"; only about data collection |
| Research Discussion, Research Dashboard | main app | unchanged | never appear in Sign |

The toggle explanation says the mode does not collect research data. The two switches stay independent. Code: no bare `research` prefix; `researchMode` only (`researchEnabled` already means logging in four routes).

### 3.3 Sentences

| Use | EN | HE | key |
|---|---|---|---|
| Toggle line 1 | Researchers propose wordings for each paragraph and test them with arguments. | חוקרים מציעים נוסחים לכל פסקה ובוחנים אותם בטיעונים. | `researchMode.help1` |
| Toggle line 2 | Comments become read-only notes. Turning this off deletes nothing. This does not collect research data. | התגובות הופכות להערות לקריאה בלבד. כיבוי לא מוחק דבר. המצב אינו אוסף נתוני מחקר. | `researchMode.help2` |
| Polarity question | Does this strengthen or critique: "{parent}"? | האם זה חיזוק או ביקורת של: "{parent}"? | `researchMode.polarityQuestion` |
| Examine question | Is this argument valid? | האם הטיעון תקף? | `researchMode.examineQuestion` |
| Examine help | Judge the argument, not whether you like the wording. | יש לשפוט את הטיעון, לא את מידת הרצון בנוסח. | `researchMode.examineHelp` |
| Evaluate question | How much do you want this wording? | עד כמה הנוסח הזה רצוי בעיניך? | `researchMode.evaluateQuestion` |
| Polarity corrected | Counted as {counted}. The author chose {chosen}. | נספר כ{counted}. הבחירה המקורית: {chosen}. (?) | `researchMode.polarityCorrected` |
| Deleted placeholder | This argument was deleted. The arguments on it remain. | הטיעון נמחק. הטיעונים עליו נשארו. (?) | `researchMode.deletedArgument` |
| Scoring | Updating the score | הציון מתעדכן | `researchMode.scoring` |
| Scoring failed | The score could not be updated. Showing the last one. | עדכון הציון נכשל. מוצג הציון האחרון. | `researchMode.scoringFailed` |
| Block: no leader | No proposed wording is wanted enough yet | אין עדיין נוסח מוצע רצוי דיו | `researchMode.block.noLeader` |
| Block: current leads | The current wording leads | הנוסח הנוכחי מוביל | `researchMode.block.currentLeads` |
| Block: not clear | Not yet clear that it holds up better than the current wording ({pct}%, needs {target}%) | עוד לא ברור שהוא עומד במבחן טוב יותר מהנוסח הנוכחי ({pct}%, נדרש {target}%) | `researchMode.block.notClear` |
| Not clear, and the current wording is untested or barely tested (links to it) | The current wording was hardly tested. Testing it too makes the comparison clearer. | הנוסח הנוכחי כמעט לא נבחן. אם גם הוא ייבחן, ההשוואה תהיה ברורה יותר. | `researchMode.testCurrent` |
| Same point: mark on an argument | Counted together with {n} more | נספר יחד עם עוד {n} | `researchMode.countedTogether` |
| Same point: its popup, then the other texts | They make the same point, so they count as one argument: | הם אומרים אותו דבר, ולכן נספרים כטיעון אחד: | `researchMode.hint.countedTogether` |
| Same point: admin action | Count separately | לספור בנפרד | `researchMode.countSeparately` |
| Same point: its popup | They make different points | הם אומרים דברים שונים | `researchMode.hint.countSeparately` |
| Same point: admin undo | Undo the separation | ביטול ההפרדה | `researchMode.countTogetherAgain` |
| Block: waiting, proposed | {n} arguments on this wording wait to be examined | טיעונים על נוסח זה שממתינים לבחינה: {n} | `researchMode.block.waitingProposed` |
| Block: waiting, current | {n} arguments on the current wording wait to be examined | טיעונים על הנוסח הנוכחי שממתינים לבחינה: {n} | `researchMode.block.waitingCurrent` |
| Period running | Stable for {days} of {total} days | יציב {days} מתוך {total} ימים | `researchMode.periodRunning` |
| Period paused | Paused: a new argument waits to be examined | מושהה: טיעון חדש ממתין לבחינה | `researchMode.periodPaused` |
| Replaced notice | This wording replaced the previous one on {date}. See the earlier wording and its arguments. | נוסח זה החליף את קודמו ב-{date}. לנוסח הקודם ולטיעונים עליו. | `researchMode.replaced` |
| Mode turned off mid-use | Research Mode was turned off. Nothing was deleted. | מצב מחקר כובה. דבר לא נמחק. | `researchMode.turnedOff` |
| Draft kept | Your text was not posted. Copy it before leaving. | הטקסט לא פורסם. כדאי להעתיק אותו לפני היציאה. | `researchMode.draftNotPosted` |

Reused keys, value unchanged: `Post`, `Cancel`, `Edit`, `Delete`, `Collapse`, `Retry`, `Advanced`, `Enable Suggestions`, `Require Google Login`, `Identity Display`, `Sign in with Google to interact`.

## 4. Hierarchy (per role)

Role: researcher, read-only viewer, guest (same tree; write nodes only for the researcher)
0 Document `/doc/{id}`
1   Work bar (document-wide: waiting for me, filters)
1   Paragraph (text, status line: state words, flag, waiting count, replacement status)
2     Paragraph wordings view
3       Current wording (first), then proposed wordings
3         Wording facts (words; "Show numbers" reveals the numbers in place)
3         Arguments (collapsed; unlimited depth inside one addressable view)
3       Earlier wordings (collapsed, last)
3       Notes (collapsed, last; only if any exist)
1   Version selector, sign/reject footer (unchanged)

Argument depth is content depth, not navigation depth: a focused argument replaces the tree inside the same view, so the role stays at depth 3.

Role: document admin, adds
0 Admin `/doc/{id}/admin`
1   Settings → Interactions: Research Mode toggle, suggested settings, Advanced (collapsed)
1   Version Control: eligible replacements, beside the existing queue
0 Document: per paragraph wordings view, Confirm replacement when eligible

## 5. Navigation model

- Global: unchanged (top bar, table of contents, admin sidebar). No new entry in the admin sidebar.
- Document-wide: one work bar. Its primary action is "Examine the next argument ({n} waiting)" / "לבחינת הטיעון הבא (ממתינים לך: {n})" (`researchMode.nextWaiting`). It replaces the top-bar "Show all comments" control in this mode.
- Local: inside a paragraph, wordings are siblings. Inside a wording, argument tree with expand/collapse. At most 2 nested levels are displayed; deeper branches show "Open the arguments below ({n})" (`researchMode.continueBranch` / "פתיחת הטיעונים שמתחת ({n})") which focuses that argument.
- Focused argument: one way back (all arguments on this wording), and the thread up to here, collapsed, each step tappable. Parent text stays visible so polarity can be read.
- Contextual: a blocker sentence links to the exact arguments that block; the flag links to the arguments that weigh against the wording; "Replaced" notice links to the earlier wording.
- Back: browser/phone Back undoes one addressable step (argument → parent view → wording → document at the same paragraph). Closing the wordings view returns focus to the paragraph's opener. Today's modals hold no URL, so Back leaves the document; this mode must not inherit that.
- URL: `/doc/{id}?paragraph={id}&wording={id}&argument={id}`. The most specific parameter wins; `?argument={id}` alone is valid and resolves its ancestors. `?show=waiting|flagged|near|mine` sets the work-bar filter. Language and direction are not in the URL. The current wording is addressed by the paragraph id.
- Reserved entry points (later phase): paragraph, wording, argument, and digest → `?show=waiting`. Sign-in must return to the full URL including query. Today `/login` falls back to the referrer's pathname and drops the query, so every sign-in link must pass `redirect` with the encoded query.
- Link resolution: to a replaced text → opens under Earlier wordings; deleted argument → placeholder with its child arguments; deleted wording → paragraph view plus "no longer available"; mode off → document at the paragraph plus the turned-off notice; no access → existing PrivateDocumentNotice.
- RTL: nesting, path order and Left/Right keys follow the text direction; polarity is never conveyed by side alone.
- Keyboard: wordings and arguments are nested lists of headings and disclosure buttons in DOM order; every action reachable by Tab; Escape closes the topmost step only; after posting, focus goes to the new argument; score changes are announced politely and never move focus or reorder the list under the reader.

## 6. Task flows

Steps count user actions from the role's home.

Role: researcher, task: examine a waiting argument (2 steps)
1. Document — tap "Examine the next argument"; the argument opens focused with its parent
2. Focused argument — Valid, Not valid or Can't judge (then "Next" repeats step 2)

Role: researcher, task: add an argument to a wording (5 steps)
1. Document — open the paragraph's wordings
2. Wordings view — Add an argument on one wording (current or proposed)
3. Composer — choose Strengthen or Critique (no default; Post stays unavailable until chosen)
4. Composer — write
5. Composer — Post; the argument appears as Waiting to be examined
Each extra step is required: the choice of polarity is the feature. Answering an argument is the same from step 2.

Role: researcher, task: evaluate a wording, or propose one (2 / 4 steps)
1. Document — open the paragraph's wordings
2. Wordings view — For or Against (the current wording can be evaluated from the paragraph itself in 1 step)
Propose: 1 open, 2 Propose a wording, 3 write (starts from the current text), 4 Post.

Role: admin, task: turn the mode on (4 steps)
1. Document — Admin
2. Admin — Settings
3. Settings — Research Mode on; suggested settings appear (Enable Suggestions, Require Google Login, Identity Display = Account name), each with its own switch showing its present value, none changed by itself
4. Settings — Save

Role: admin, task: find what blocks a paragraph (2 steps)
1. Document — filter "Close to replacing" (`?show=near`)
2. Paragraph — read the blocker list; each blocker is a link

Role: admin, task: confirm an eligible replacement (3 steps; see Q2)
1. Document — filter "Close to replacing", open the eligible paragraph
2. Wordings view — Confirm replacement, see current and proposed text
3. Confirm — done; conditions are re-checked at this moment, else the new blocker is shown

Role: viewer, tasks: see where a paragraph stands (0: status line; 1 to open) / read why a wording is contested (2: open paragraph, open Arguments) / read an earlier wording and its arguments (2: open paragraph, open Earlier wordings).

Role: guest, tasks: read (0-1 as viewer; public documents) / take part (3: tap any write action, sign in with Google, land on the same paragraph, wording or argument with the action available; drafts are never asked for before sign-in) / open a private link (2: PrivateDocumentNotice, sign in).

## 7. Screen inventory

| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| Document, work bar | `/doc/{id}` | Say what needs me | "No argument waits for you" and what else can be done | counts withheld, text readable | bar hidden, document still works | viewer and guest: filters only | all examined: same as empty |
| Paragraph status line | same | Say where this paragraph stands in words | "Not yet tested"; no proposals: "Propose a wording" | paragraph text shown first | text stays; "Status unavailable" | read only | "Replaced on {date}" |
| Wordings view | `?paragraph=` | Compare wordings | only the current wording + propose action | skeleton below the known text | Retry | composer absent; guest: sign-in action | replaced notice |
| Arguments | `?wording=` | Show the tests of one wording | "No arguments yet. What would strengthen it or critique it?" | list placeholder | Retry | read only | n/a |
| Focused argument | `?argument=` | Read, examine, answer one argument | "No arguments on this one" | path first | Retry | read only | examined: own choice shown, changeable |
| Argument composer | in place | Post with polarity | n/a | posting | text and polarity kept, Retry | never opens | focus on new argument |
| Numbers | in place under a wording | Show Evaluation, Corroboration with range, amount of testing, waiting count and combined score, each separately | "Not yet tested" replaces C and its range; E shows "No evaluations" | n/a | last value, scoring-failed line | all may read | n/a |
| Replacement status | in wordings view | Say how far and what blocks | "No proposed wording" | n/a | "Status unavailable", never "eligible" | confirm absent unless admin | earlier wording link |
| Earlier wordings | in wordings view | Keep text, final numbers and arguments of past texts | absent | placeholder | Retry | all may read | n/a |
| Notes | in wordings view | Keep old comments readable | absent | placeholder | Retry | all may read | n/a |
| Settings block | `/doc/{id}/admin/settings` | Turn on, tune | defaults | existing | existing | viewer-level redirected (existing) | Saved |

Cross-cutting states:

| State | Behaviour |
|---|---|
| Frozen document (`isFrozen`) | Everything readable, including trees, numbers and Earlier wordings; all writes absent; existing frozen banner. Waiting period is paused, and the status says so. Note: today freezing removes the whole interaction bar, so the reading entry must not live in it. |
| Live-update Stop in SuggestionThread | Not offered in this mode; it is called frozen in code and is a different thing. |
| Mode turned off mid-use | On next write or refresh: notice, view closes to the paragraph, unsent text stays copyable. Server refuses argument writes. Arguments stay stored and unseen; turning on again restores all. |
| Suggestions off, mode on | Existing wordings and arguments work; "Propose a wording" absent; admin sees a pointer to the setting. |
| Scorer pending | Argument is visible at once; "Updating the score"; old numbers remain; replacement cannot become eligible meanwhile. |
| Scorer failed | Last score with the failure line; automatic retry; replacement held; admin sees Retry. |
| Argument deleted, has child arguments | Placeholder, author and text gone, child arguments kept and readable; it carries no weight (Q8). No replies: disappears. |
| Polarity corrected | The counted polarity leads; the author's choice is stated beside it; author is told on next view. |
| Hidden identity | Pseudo-names, the same for one person across the document. Authors know their own items ("You"). |
| Survey required first | Existing demographics block precedes any write, then returns to the action. |
| Own item | Author cannot examine their own argument; control replaced by "Yours", not a disabled button. Own wording: Q5. |
| Arrived while someone else replaced the text | Notice, the reader's wording stays open under Earlier wordings. |
| Offline or write refused | Optimistic change reverts with a message; no alert dialogs. |

## 8. Findability

- Document (many paragraphs): filters All / Waiting for me / Wanted but not holding up / Close to replacing / Mine, each with a count, plus the existing table of contents. Order is always document order. "Waiting for me" excludes my own arguments and those I examined.
- Wordings (more than one phone screen): current wording always first; then by combined score, highest first; ties oldest first. Alternative sort: Newest. Order refreshes only on open or on request, never while reading. The random and consensus sorts are not offered. Each wording is shortened on the list with differences from the current wording discoverable; after 5, "Show {n} more".
- A wording below zero, or deleted by its author, is not hidden by score; hiding is an author or admin act only.
- Arguments: at one level, waiting first, then most examined; all levels below the first collapsed, with child counts and waiting counts on the collapsed row, so a branch needing work is visible without opening it. Group order is not by polarity; a polarity filter (All / Strengthen / Critique) appears when a level exceeds 8.
- Deep trees on a phone: 2 visible levels, then focus (section 5). Indentation never grows past that. A search box is not needed at 5-20 people; revisit past about 100 arguments per wording.
- Earlier wordings: newest first, dated.

## 9. Open questions and assumptions

Each has a recommendation; [build] changes the build.

Q1 Word-state rules. Recommend, in this order, n = examined arguments in the tree, [L,H] = 80% interval: n=0 → Not yet tested; n 1-2 → Barely tested; H<0.35 → Refuted; L>0.5 → Holding up; otherwise Contested. Flag "Wanted but not holding up": E>0, at least 2 evaluators, n>=1, and C<0.45. All in one constants file, not in Advanced. Calibrate on one real document before launch. n, not C, separates untested from tested at 0.5.
Q2 [build] Does eligibility replace by itself? Brief says "becomes eligible". Recommend admin confirms, through the existing review queue and executeReplacement; auto replacement later. Auto and deadline modes are dead code today.
Q3 [build] Must the two consensus-driven functions be off? `fn_createReplacementQueueItem` and `fn_autoRemoveParagraph` act on evaluations alone and would contradict the rule. Recommend both skip documents with the mode on.
Q4 [build] What happens to a paragraph's counters and arguments at replacement? Today text swaps, counters reset to 0, evaluation documents stay, other proposals get `forVersion` and vanish. Then the new current wording starts at E=0, RS=0, and loses to any proposal above 0; old-text arguments (children of the paragraph) would attach to the new text. Recommend: the new current wording keeps the winner's evaluations and arguments; old arguments are stamped with the version they tested and move to Earlier wordings with their final numbers; other proposals stay live. Evaluations of the old text do not carry over as evaluations of the new one.
Q5 [build] May an author evaluate their own wording? Server refuses today, which with 5 researchers loses a fifth of the signal and lets whoever imported the document never evaluate the current wording (the same creator check runs on paragraphs). Recommend: paragraph creator may evaluate the current wording; an author may not evaluate their own proposal (unchanged).
Q6 [build] One proposal per person per paragraph? The check today also counts deleted and promoted ones, so such a person is locked out. Recommend no limit in this mode, and count only live ones elsewhere.
Q7 [build] May a wording be edited after others evaluated or argued? Edits would change what was tested. Recommend: locked from the first evaluation or argument by another person; propose a new wording instead. Same for arguments after the first examination or reply. Admin edits to the current text in the editor create an Earlier wording, or are refused with the mode on.
Q8 Deleted argument: who, and what of its score? Recommend the author, only while unexamined and without replies; otherwise admin only; deleted = zero weight, replies shown but inert.
Q9 What makes an argument examined? Recommend one examination by someone other than its author; fine for 5-20 people. A quorum would be an Advanced value later.
Q10 [build] Waiting period: pause or restart? Recommend a waiting argument pauses, keeping elapsed days; loss of lead or P<0.9 restarts; freezing pauses. A burst of arguments can stall replacement: recommend no limit in v1, admins see who is waiting on what.
Q11 [build] Comparison with an untested current wording. C=0.5 with a wide interval makes P>=0.9 hard, and an untested proposal must not win on breadth of wish. Recommend the proposed wording must also be "Holding up" to become eligible.
Q12 [build] The existing scorer (`fn_onChatStatementCreated`) ignores every statement whose `sourceApp` is not Chat, and evidence whose parent is not an option or evidence. So no Sign argument is scored, and one under a paragraph would fail twice. Recommend a Sign path that also accepts paragraph parents, only for documents with the mode on.
Q13 [build] Evaluation scale: API accepts only ±1; the model is -1..1. Recommend For/Against (±1) in v1. Withdrawing = tap again.
Q14 Suggestion "Reasoning" field: recommend absent in this mode's composer (arguments replace it); existing text shown as a Note. Not auto-converted.
Q15 Insertion points, refinement, AI synthesis, merge, typing indicator, Accept: recommend insertion points keep today's behaviour, unscored. Refinement, AI synthesis and merge controls are not offered; AI-made wordings already present stay as proposed wordings. Typing indicator stays. Direct Accept is hidden so it cannot bypass replacement; an admin override is a later decision.
Q16 [build] Viewer-level people pass `isVerifiedDocumentAdmin` (it ignores level), so today they get admin controls on the document page. Recommend the mode uses permission level.
Q17 [build] `requireGoogleLogin` is enforced on comments, comment evaluations and signatures, not on the suggestion and suggestion-evaluation routes. Recommend enforcing on every write in this mode. Who may write otherwise: anyone with document access, including anonymous visitors on a public document; hence the suggestion.
Q18 [build] Version history reads every hidden child of a paragraph, whatever its type. Hidden options (deleted suggestions) and hidden arguments would appear as versions. Recommend filtering to `'paragraph'` children. Its list component is built but mounted nowhere; Earlier wordings becomes its home.
Q19 Should a person see others' scores before contributing? Recommend yes; this is open testing, not a survey.
Q20 Advanced: Refutation weight W / משקל ההפרכה, Waiting period (days) / תקופת המתנה (ימים), Closure threshold / סף ההחלפה. Keys `researchMode.advanced.*`. Recommend a plain-language line and default beside each, "Reset to defaults", and that changes re-score the document and restart the period, said before saving. Label the third "Certainty needed" / מידת הוודאות הנדרשת (?) so "closure" is never shown.
Q21 HE name. Recommend מצב מחקר with the rules in 3.2. Alternative if testers confuse it with מחקר אקדמי: מצב חוקרים. One key to change.

Assumptions: one current wording per paragraph; researcher is not a stored role; English `Strengthen`/`Critique` values stay shared with Chat; the mode applies to a whole document, never to one paragraph; W and thresholds are per document. If a researcher role is later stored, section 1 and Q17 change.

## 10. Handoff to UX

Fixed by this spec: the labels and their one meaning; current wording first; wordings, Earlier wordings, Notes as one addressable view; URL shape and Back; words before numbers; the five numbers separately readable (waiting count and flag also visible without opening them); Evaluation and Corroboration never in one control or number; flag ahead of the state; polarity chosen with no default; two visible levels then focus; blocker sentences linked; order frozen while reading; frozen documents readable; no alert dialogs; keys in seven languages; AA, keyboard and screen-reader order as in section 5.

Yours to decide: whether the wordings view is in place, beside or full screen at each width; how state, flag, range and amount of testing look, without colour alone; placement of the work bar and filters; form of the "Show numbers" reveal and of the differences view; density and shortening of long wordings; how the path is shown on a narrow RTL screen; what the collapsed row of a branch contains beyond text, polarity, author, child count, waiting count; motion, if any; whether the confirm step reuses DiffView.

## 11. Decisions (2026-12-03)

Tal: "Go with what you think is right, and follow the Popperian-Bayesian principles." The recommendations in section 9 stand, except:

- Q1. States use C and the tests behind it, in this order. n counts examined arguments in the wording's tree. n=0: Not yet tested. n=1: Barely tested. C<=0.35 with at least one standing critique: Refuted. C>=0.6 with at least one critique examined and survived: Holding up. C>=0.6 with no survived critique: Barely tested, because support alone is not a test survived. Otherwise: Contested. (Section 9's L>0.5 would call the winner of the agreed ten-step scenario Contested.) Calibrate on one real document.
- Q4. At replacement the winner's evaluations and arguments become those of the current wording, the old ones are archived with their version, and other proposals stay live.
- Q6, Q18. Both fixes apply in Research Mode only; with the mode off nothing changes.
- Q9, plus: nobody endorses or rejects their own argument. A claim is not tested by its author.
- Q11. No "Holding up" requirement for replacement. The rule stays: highest RS above 0, P(C leader > C current) >= 0.9, nothing waiting, for the waiting period.
- Waiting: an argument waits when neither it nor anything below it, at any depth, has been examined.
- Model defaults: W = 4, 7 days, 0.9. An untested current wording gets no special protection beyond its own wide posterior.
- Section 1's admins add and delete paragraphs; automatic removal is off. An admin confirms each replacement.
- Scorer: kept out of the shared scorer registry, because Chat's `getScorer()` takes the last one registered.

## 12. Decisions after the simulation (2026-12-03)

Five AI researchers argued over one paragraph twice. Tal agreed to:

- Examine has a third answer: **Can't judge** / אין לי דרך לשפוט (`researchMode.cannotJudge`). It is stored, removes the argument from "Waiting for me", and counts for nothing: the argument still waits.
- An argument may carry one source link (`researchMode.sourceLink`), so a claim only its author could check can be checked by others.
- A proposal says which wording it improves on (`researchMode.improvesOn`, `.improvedBy`). Its tests start from zero and nothing is inherited: the old arguments stay in sight for people to raise again.
- "Not yet tested" and "Barely tested" stay the words for a wording that has only support (section 11, Q1).
- Phase 5, changing section 11 (Q11, Q10): a wording is eligible only after at least one critique of it was examined and it survived, and the waiting period restarts whenever a new wording is proposed on the paragraph.
- Argument text stays as readable as suggestions are.
- Comments are read-only in the mode, on the server too. Their authors may still delete them.

Phase 4 leaves to Phase 5: replacement status, Earlier wordings, the "Close to replacing" filter.

Also from the Phase 4 review:

- The count behind "Barely tested" is of arguments examined directly: one examination counts once.
- A person may delete their own proposal while nobody evaluated it or argued on it. There is no editing: propose again.
- Deferred to Phase 5: deleting one's own old comment from Notes, and showing the reasoning of an old suggestion as a note.

## 13. Phase 5 as built (2026-12-03)

- A wording keeps its id for life. The original text is the paragraph itself; every later one is its option. A replacement changes which is current (`researchCurrentWordingId`) and records the old one (`researchEarlierWordings`); no argument or vote moves.
- The clock is a state per paragraph (`researchReplacements`, server-only), updated with every score. Time passes by itself, so nothing has to run on schedule. Pause: a waiting argument, an unscored argument, a frozen document. Restart: another lead, not clear, not tested, a new proposal, other advanced values, another current text, the mode turned off and on.
- An argument the AI could not score keeps its fallback numbers and does not hold the replacement.
- An admin confirms in the paragraph. Confirming looks again at everything in one transaction, and refuses while a vote or argument is not yet counted.
- In the mode, every older way to change a text is refused once it was tested: direct accept, accept with other text, queue approval, AI version publishing and changes, the API and the editor.
- If a tested text is changed outside the mode (the mode was off), its tests stay with the old words as an earlier wording, and the new words start untested.
- A job is removed when done; one that remains means something is not counted, and holds a confirmation.
- Removing a person keeps a text that is or was the document's, without their name.
- Votes cast before the mode do not count (Tal, 2026-12-03).

## 14. Phase 6: email out (2026-12-03)

- Object: **Email updates** / עדכונים במייל (`researchMode.following`), one per person and document: every new wording and argument, once a day, or off. It is in the work bar, for anyone signed in.
- People invited to the document (owner, admins, viewers) follow it once a day from the start. Others start off and choose. A removed or banned person, or one who may no longer read the document, gets nothing.
- An email names nobody (names may be hidden, or removed before it is sent). It shows the current wording beside the proposed one, the argument and what it answers, and opens exactly there. It never carries votes, scores or states.
- Nobody is written to about their own contribution. Votes, edits and deletions send nothing. Mute and Sign's own email switch in a person's notification settings win.
- The daily email waits in the notification queue for 06:00 UTC. Before any email goes out the server checks again: mode on, still following, may still read; a text deleted meanwhile is left out, and nothing is sent if nothing is left. Sent texts are removed from the queue.
- The unsubscribe link asks before it acts (mail scanners open links), needs no sign-in, and works with the mode off.

## 15. Clarity pass (2026-12-03)

The questions each screen answers, in this order:

| Screen | Questions |
|---|---|
| Work bar | What is this? What do I do next? What shall I see? |
| Closed paragraph | Where does the text stand? Is there work here? How near is a replacement? |
| Open paragraph | What stops a replacement? What is the current wording worth? What else is proposed? |
| Wording | Do you want it? Does it hold up to arguments? |
| Argument | What is it about, and which way? Is it valid? Who answered it? |

What changed (sections 3-8 hold otherwise):

- **How it works** / איך זה עובד: five lines at the top of the work bar, one for each act, in the words of the buttons. Open until the reader closes it; remembered in the browser.
- One primary action in the bar. Guests get "Sign in to take part" there, and readers a sentence. The filter and email updates are two selects. A filter says how to leave it, and says when nothing matches.
- A wording has two named blocks that never mix: **Do you want this wording?** (round For / Against, and the result in words) and **Does it hold up to arguments?** (state, what the state means, arguments). Side by side when wide.
- Every state has one sentence of meaning (`stateMeaning.*`); the flag's sentence comes before the state's.
- An argument says what it is about: "Critique of the wording", "Strengthens the argument above" (`relation.*`). Strengthen and Critique stay the composer's choices.
- Examining: Valid, Not valid, Can't judge (boxes with a sign; For/Against are round without one). An answered argument takes one line, "Your answer: … Change". An argument somebody examined says if it holds up so far (`verdict.*`), in the words of the wording's states.
- It never says whether an argument helps the wording: that would invite judging it by the result.
- **Replacing the current wording** comes first in the open paragraph, as the six conditions: wanted and leads, survived a critique, clearly better, nothing waits, waiting period, an admin confirms. Each is done, now, or later; what is missing is told under its condition and linked. A closed paragraph says how many are met. With no leading proposal there is only the reason.
- Numbers stay behind "Show numbers"; each says what it means (`numberHelp.*`).
- The current wording's text is not shown twice: the card says it is the text above, unless the page shows another one.
- Improving a wording opens the form inside that wording. "Propose a wording" starts from the current one, which has no second button.
- Focused argument: back to all arguments on the wording; the thread, collapsed, one step per line; what it is about; the argument.
- In this mode the reading progress ("x of y reviewed") is absent, since paragraphs are not approved one by one, and the sign/reject footer waits at the end of the document with "When the wordings are agreed, sign or reject the whole document here". Both unchanged with the mode off.

A closed paragraph shows what can be done with it: "Propose a wording" and "Arguments (n)". A page whose mode was turned off offers "Refresh".

## 16. Visual hierarchy (after Tal's review, 2026-12-03)

This replaces the layout parts of section 15; objects, names, flows and links are unchanged.

1. **The text first.** Paragraph and wordings share one white card; the paragraph text is the largest and darkest thing in it.
2. **One row of actions** under every wording: want it (round thumbs, bar from a middle), holds up (shield, bar), arguments (bubble, count), waiting (hourglass, count). At the end: pencil, differences, numbers.
3. **Everything else on request.** "Proposed wordings" opens the list with the replacement conditions as six segments; arguments open from the bubble. Opening a wording hides the other proposals.
4. Only actions that start something keep words: "Propose a wording", "Add an argument", "Examine the next argument".
5. An icon always has a name (read aloud, shown on hover). The numbers panel and the filter line say the meaning in words, for touch screens.
6. Colour never stands alone: critique is minus, strengthen is plus, a shield carries its sign, wish is round and examination is square.

### Amendment (Tal, 2026-12-03)

7. **Grouping without lines.** Near belongs together, far is another thing; arguments stand in two columns, strengthening and critique (one under the other on a phone); the three answers share one ground; the answer given is the solid one; only the leading proposal has a ground of its own. Lines are kept only where people type and for keyboard focus.
8. **Every icon explains itself** in a small popup: hover, keyboard focus, or a long press; icons that only show something also open on a tap.
9. **Anonymous by default.** People are Researcher 1, 2… unless an admin turns on "Show account names" (`signSettings.researchShowNames`). No other identity setting changes this.

10. **Each card lays itself out by its own width** (container queries). Wide: up to 1200px, arguments and proposals in two columns, the leading proposal across. Narrow: opinions on one line, actions on the next. Very narrow: icons only. "How it works" starts closed on a phone.
11. **Sentence and menu are never mixed.** Every wording is a sentence (a line at its side, large type) followed by one grey bar holding all its controls, including the opener of its proposals. What opens is a white panel under the bar. Arguments follow the same order: who, sentence, bar. This replaces the card around a paragraph (items 7–9).
12. **Menus appear on demand.** Where the pointer can hover, a sentence's menu shows while the reader points at it. A click or tap keeps it open, one at a time; a second one, or one elsewhere, closes it, with whatever it had opened (not while a form is open in it, so no writing is lost). The motion is ordinary Sign's (ParagraphCard): no room at rest, it slides open under the sentence in 0.32s, after 0.12s of pointing, so passing over opens nothing. Panels take 0.42s, both ways. No background behind the sentence; its line darkens. It stays while something it opened is open, and always for keyboard and screen reader. One line in the bar says so.
13. **One look for what can be pressed** (`_keys.scss`). Nothing else may look like it, and no grey bar stands behind a menu.

    | Kind | Look | Examples |
    |---|---|---|
    | Main action | Solid, dark pill, one per place | Next argument, Post, Confirm |
    | Key | Flat light-blue pill, 44px, no edge or shadow; choices of one question share one pill | Thumbs, examine, arguments, proposals, propose, filters, choices, Cancel, Delete, folding headings |
    | Key, chosen | Solid: green or red for a vote, dark for a filter | My vote, the filter that is on, the side chosen |
    | Key, open | Stronger blue | Arguments or proposals that are open |
    | Link | Underlined, no fill | A source outside the document |
    | Information | No fill, edge or round shape; help cursor where it explains | Meters, counts, crown, hourglass, verdict, + and − of a side, names, the five steps |
    | Text field | White, dark line | Argument, source |

## 17. Questions, parts and consequences (2026-12-04)

Rules are those of the approved plan. Branch A builds questions, answers and old critiques; B parts; C consequences. Until B and C ship, their places are absent, not empty. [assumed] = not in the plan, decided here. Keys are `researchMode.*`, in seven languages. Mode off: nothing.

### 17.1 Objects, one name each
All are `StatementType.evidence` with server-only `researchLink` (absent = argument), shown only in their own place.

| Concept (code) | EN / HE | Lives under | Life |
|---|---|---|---|
| Question (`question`) | Question / שאלה | wording or argument | Open → Answered → Open again if its last answer is deleted. Or → Critique, or Deleted |
| Answer (`researchAnswers`) | Answer / תשובה | nowhere of its own: on a wording it is a proposed wording, on an argument a new version of it | as a wording or argument |
| Old critique (`researchCarriedFrom`) | Critique of an earlier wording / ביקורת על נוסח קודם | the wording that improves | Waiting → Judged; or Withdrawn |
| Part (`premise`) | Part / חלק; list: Parts that must hold / מה חייב להיות נכון | one or several wordings | Untested → Holds / Failed / Not needed |
| Consequence (`consequence`) | Consequence / תוצאה | wording | Not judged → Likely / Unlikely; its good or bad is separate |
| Blocked (`isBlocked`) | Blocked / חסום | wording, derived | on while a needed part failed |

"Answer" belongs to questions only: arguments under an argument stay "Arguments below this one", and code mode `answer` in ArgumentItem becomes `reply`. Parts and consequences are claims about a wording, never about an argument; arguments can be added under both, at any depth. Questions are asked on wordings and arguments only.

### 17.2 Where things are, and what closes them
0 Document
1   Paragraph
2     Wording: sentence, then one row: want it · holds up · Check this (count) · Ask · [one mark] · proposals · tools
3       Check this, three places, one shown at a time
3         Is it right?: questions, then arguments
3         Can it hold?: parts
3         What will happen?: consequences

- **Check this** takes the place of the arguments bubble: same spot, opening the same panel (`?wording=`). It opens at Is it right?, unless a link or the mark says another place. The place is remembered while the wording is open; it is not in the URL and not a Back step. Its key says the place's name and its count, so a place with work is seen without opening it.
- **Ask** opens a one-field form under the sentence; it starts on the current wording of a closed paragraph too. After Post, Check this opens with the new question in view. On an argument, Ask sits in that argument's row.
- **One mark at most**: blocked, else open questions. The hourglass no longer has its own spot: waiting is shown on the Check this key and on the place's key. Open questions with no mark of their own (a blocked wording) are still counted on Is it right?. The mark opens its place.
- **Questions** stand first in Is it right?, unanswered first, then newest. An answered one shows its answers as links to the wordings; more than three open behind "Show {n} more". On an argument they are the first things below it. On the new wording, the existing "Improves on" link is joined by "Answers: {question}".
- **Parts** and **consequences** are sentences, each followed by its question and big keys. Waiting first, then oldest. Consequences stand in three groups: bad, good, not rated yet; inside a group likely first, and unlikely ones last and lesser. No sum, no score, no line to E or C.
- Closing: a second press on Check this, Escape, Back, or a press elsewhere, as in section 16.12. Ask, answer, part and consequence forms are writing: they close by Cancel or Escape only, keep their draft, and count as "a form is open". `orphanDrafts` must know the new places.
- Posted: a form closes and focus goes to what was posted. An answer goes to the new wording (`?wording=`), as a proposal does today.

### 17.3 Flows (steps from the document)
- **Ask** (3): Ask, write, Post.
- **Answer a question on a wording** (4): open the question's Answer, write a short answer, Continue (AI joins it; the sentence is editable; on failure a plain join, with a line saying so), Post. The same form as "Improve this wording": base = the asked wording, the joined sentence in its text field, the short answer above it.
- **Answer on an argument** (4): the argument's author only; same form, "Update my argument". The new version starts untested. The old one says it was updated, links to the new one, stays readable, and stops counting.
- **Judge what waits** (2 each): the work bar's main key, then one answer. The key walks through everything that waits. Next passes over an item left unanswered until the page reloads; parts have no "Can't judge", so without this it would return to the same part.
- **Add a part or consequence** (4): Check this, the place, Add, write and Post. With AI: "Suggest with AI", then Add or No on each; each can be edited first. Whoever adds it is its author. Leaving discards the rest; nothing was stored.
- **Old critique**: no one carries it by hand. The critic has "This answers me"; it withdraws the copy only, after one confirmation.

### 17.4 Labels
| Key | EN | HE |
|---|---|---|
| check · hint.check | Check this · Is it right, can it hold, what will happen | לבחון · האם זה נכון, על מה זה נשען ומה יקרה |
| place.right · .hold · .future | Is it right? · Can it hold? · What will happen? | האם זה נכון? · על מה זה נשען? · מה יקרה? |
| ask · hint.ask | Ask · Something is not clear? It changes no score | לשאול · משהו לא ברור? השאלה לא משנה ניקוד |
| question · questions · askPlaceholder · openQuestions · questionOpen | Question · Questions · What is not clear? · Open questions: {n} · No answer yet | שאלה · שאלות · מה לא ברור? · שאלות פתוחות: {n} · אין עדיין תשובה |
| answer · answersTo · answerList | Answer · Answers: {question} · Answers ({n}) | לענות · תשובה על: {question} · תשובות ({n}) |
| answerShort · answerContinue · answerJoining · answerJoined · answerPlain · answerHelp · answerArgument · answerArgumentHelp | Your short answer · Continue · Joining it to the sentence · The new sentence. You can change it · AI did not help this time. Please edit the sentence · It becomes a new wording beside the others · Update my argument · The new version replaces it and starts untested | התשובה בקצרה · להמשיך · משלבים במשפט · המשפט החדש. אפשר לשנות אותו · ה-AI לא עזר הפעם. אפשר לערוך את המשפט · זה יהיה נוסח חדש לצד האחרים · לעדכן את הטיעון שלי · הגרסה החדשה תבוא במקומו ותתחיל בלי בחינה |
| onlyAuthorAnswers · superseded | Only the argument's author can answer · Updated. To the new version | רק מי שכתב את הטיעון יכול לענות (?) · עודכן. לגרסה החדשה |
| toCritique · toCritiqueHelp · toCritiqueYes | Turn into a critique · Without an answer it cannot be assessed. Others will examine it · Yes, turn it | להפוך לביקורת · בלי תשובה אי אפשר לשפוט. אחרים יבחנו זאת · כן, להפוך לביקורת |
| carried · carriedHelp | Critique of an earlier wording · Asked again, because the sentence changed | ביקורת על נוסח קודם · נשאלת שוב, כי המשפט השתנה |
| stillApplies · stillApplies.endorse · .reject | Does it still apply? · Yes, still · No, not any more | האם היא עדיין נכונה? · כן, עדיין · לא, כבר לא |
| cannotJudge (existing) · hint.stillReject · ownWordingCarried | Can't judge · Counts half: the text was changed to pass it · Your wording. Others judge this | אין לי דרך לשפוט · נספר כחצי: הטקסט שונה כדי לעמוד בה · הנוסח שלך. אחרים שופטים כאן |
| answersMe · answersMeHelp · answersMeYes | This answers me · Your critique leaves this wording. It stays on the earlier one · Yes, withdraw | זה עונה לי · הביקורת שלך תוסר מהנוסח הזה ותישאר בקודם · כן, להסיר |
| duplicateWording · openExisting | This wording is already here · Open it | הנוסח הזה כבר קיים · לפתיחתו |
| part · parts | Part · Parts that must hold | חלק · מה חייב להיות נכון |
| addPart · partPlaceholder · noParts | Add a part · What must be true for this? · No parts yet | הוספת חלק · מה חייב להיות נכון? · אין עדיין חלקים |
| partQuestion · partHelp · part.true · .notTrue · .notNeeded · hint.notNeeded | Is this true? · If a needed part is not true, the sentence cannot hold · True · Not true · Not needed · The sentence can hold without it | האם זה נכון? · אם חלק נחוץ לא נכון, המשפט לא מחזיק · נכון · לא נכון · לא נחוץ · המשפט מחזיק גם בלעדיו |
| partState.waiting · .holds · .failed · .notNeeded · partShared · partFromAnswer | Not yet tested · Holds so far · Not true so far · Not needed · Also in {n} other wordings · From an answer | טרם נבחן · מחזיק עד כה · לא נכון עד כה · לא נחוץ · גם בעוד {n} נוסחים · מתוך תשובה |
| blocked · blockedBy · block.blocked · step.unblocked | Blocked · Cannot hold: {part} · A part of it is not true: {part} · No part of it failed | חסום · לא מחזיק: {part} · חלק ממנו לא נכון: {part} · אף חלק לא נכשל (?) |
| consequence · consequences | Consequence · Consequences | תוצאה · תוצאות |
| addConsequence · consequencePlaceholder · noConsequences | Add a consequence · If this, then… · None yet | הוספת תוצאה · אם כך, אז… · אין עדיין תוצאות |
| willHappen · will.true · .notTrue | Will it happen? · Will happen · Won't happen | האם זה יקרה? · יקרה · לא יקרה |
| howGood · face.1 to face.5 · hint.howGood · group.bad · .good · .unrated · likely · unlikely · notJudged · undecided | How good is it? · Very bad · Bad · Neither · Good · Very good · If it happens. Not whether it will · Bad · Good · Not rated yet · Likely · Unlikely · Nobody judged it yet · Undecided | כמה זה טוב? · רע מאוד · רע · לא טוב ולא רע · טוב · טוב מאוד · אם יקרה. לא האם יקרה · רע · טוב · טרם דורג · סביר · לא סביר · איש עוד לא שפט · לא מוכרע |
| suggestAi · suggesting · suggestAdd · suggestNo · suggestHelp · suggestNone · suggestFailed | Suggest with AI · Looking for suggestions · Add · No · Only what you add is kept · No suggestions · AI is not available now | הצעות מ-AI · מחפשים הצעות · להוסיף · לא · נשמר רק מה שמוסיפים · אין הצעות · ה-AI אינו זמין כרגע |
| ownItem · askLimit · email.newQuestion · .newPart · .newConsequence | Yours. Others judge it · Too many in a short time. Try again later · New question · New part that must hold · New consequence | שלך. אחרים שופטים · יותר מדי בזמן קצר. אפשר לנסות שוב מאוחר יותר · שאלה חדשה · חלק חדש שחייב להיות נכון · תוצאה חדשה |
| questionsForMe | Questions on your texts: {n} | שאלות על הטקסטים שלך: {n} |

Reused: Post, Cancel, Delete, `confirmDelete`, `notSaved`, `noLongerAvailable`, `scoring`, `showMore`, `addArgument`. Deleted items use `noLongerAvailable`. Suggestions are labelled as AI until added.

Changed strings (EN / HE): `nextWaiting` "Check the next one ({n} waiting)" / "לבחינה הבאה (ממתינים לך: {n})"; `next` "Check the next one" / "לבחינה הבאה"; `nothingWaits` "Nothing waits for you…" / "שום דבר לא ממתין לך…"; `block.waitingProposed`, `.waitingCurrent`, `periodPaused`, `step.examined`, `numberHelp.waiting`: "arguments" becomes "arguments and parts" / "טיעונים וחלקים"; `freshStart` "The new wording starts untested. Critiques that still stand will be asked again." / "נוסח חדש מתחיל בלי בחינה. ביקורות שעומדות בעינן ייבחנו שוב."; `hint.arguments` gives way to `hint.check`.

### 17.5 Links and emails
- New parameters `question`, `part`, `consequence`; `argument` is the most specific, then these three, then `wording`, `paragraph`. Each alone is enough: it opens paragraph, wording, Check this, the place, and scrolls to the item. A question, part or consequence opens inside its place; only an argument is focused. An argument under a part or consequence is focused with that item as its root on the thread; its way back is the item's place.
- A part shared by several wordings opens on `wording` if that one has it and lives; else the current wording, else the leading one, else the newest live one; else Earlier wordings, read only.
- `question` of one turned into a critique opens the argument (same id). `argument` of an updated one opens it, with the link to the new version. An old critique's link is its own; its original stays where it was. A withdrawn one: "no longer available" and the wording.
- Emails: question, part and consequence are sent like an argument, with its sentence and where it is asked. An answer goes out as a new wording (or updated argument), once. A carried copy is never sent as a new critique; the new wording's email covers it [assumed]. AI suggestions send nothing until added.

### 17.6 Who is waited for
| Item | In "Waiting for me" until I | Not for | Holds up a replacement |
|---|---|---|---|
| Argument | examine it (as today) | its author | as today |
| Old critique | answer Yes / No / Can't judge | its critic, the proposer of the new wording | until somebody judges it |
| Part | answer True / Not true / Not needed | who added it, the proposer of any wording it belongs to [assumed: a claim is not tested by its author] | until somebody answers; then only if it blocks |
| Consequence | answer "Will it happen?" (or Can't judge); the face is optional | who added it (they may give the face) | never |
| Question | never | all | never |

- A shared part counts once. Nothing on earlier wordings, or under a deleted, withdrawn or updated item, waits. Order of the queue: document order; inside a wording arguments and old critiques, parts, consequences.
- A part judged Not needed by most stops blocking and stops holding; its hourglass is gone after the first answer, whatever it was.
- Numbers shown as "Waiting": arguments, old critiques and parts. Consequences count in "Waiting for me" only, so the two numbers can differ; the hint of each says which. Can't judge clears my list and nothing else, as in section 12.
- **Questions on my texts**: one icon key with a count beside the main key in the work bar, only when above 0. Mine = open questions on my live wording, or on my argument. It opens the next one. They also bring their paragraph into the filter Mine. The current wording of an imported document has no such owner; its questions are seen by its mark.

### 17.7 Who sees which action
| | Guest | Reader | Researcher | Own item |
|---|---|---|---|---|
| Read all places, marks, answers | if public | yes | yes | yes |
| Ask, Answer (wording), Add, Suggest with AI | sign in, back to the same place | absent | yes | yes |
| Answer (argument) | absent | absent | absent | argument's author |
| Judge (arguments, old critiques, parts, will it happen) | sign in | tally only | yes | tally and "Yours" |
| Faces | sign in | result | yes | yes |
| Turn into a critique | absent | absent | absent | asker, while unanswered |
| This answers me | absent | absent | absent | the critic |
| Delete | absent | absent | absent | question while unanswered; part or consequence until anybody judged it or argued on it. A part from an answer: no, it goes with its sentence |

Admin adds: Delete of any item. No more judgement than a researcher. A guest's Judge key sends to sign in; no draft is asked first. Frozen: reading only. Own questions may be answered by the asker. Deleting a wording takes its questions, and parts in no other wording.

### 17.8 States and phone
- Loading: the places' keys are shown, content waits. Error: the line and Retry. Posting keeps the text on failure. Identical wording: the form stays open with the text, the message, and the link to the existing one. Blocked: in the replacement steps as a seventh condition after "survived" (`step.unblocked`); the failed part is named and linked. A blocked proposal may lead. A blocked current wording is marked, and nothing else.
- An empty place is its one sentence and its Add key (and Suggest). No tab is ever disabled or hidden for being empty, nor opened by itself.
- Phone: the row wraps to two lines and nothing needs a hover. Want it, Check this, Ask and the mark are the first line's; tools are behind the second. The three places are keys on one line with short names, or one under another if they do not fit; never a sideways scroll. One column; keys of one question stay together; AI suggestions come one under another. Enlarged text (200%) wraps and cuts nothing. Order and arrow keys follow reading direction; faces run bad to good in it, and each has its word.

### 17.9 Conflicts with earlier sections, resolved
1. Section 12 ("nothing is inherited", `freshStart`): replaced. No test is inherited, but critiques that stand or are unexamined come along, waiting.
2. Sections 4, 15, 16.2: the arguments bubble becomes Check this; "pending" moves onto it. "Add an argument" stays in Is it right?.
3. Section 16.4: Ask and Check this have words too; on very narrow screens icons with popups (16.10). Ask must not use the `?` icon of Can't judge, nor the bubble of arguments.
4. Section 15, three answers: parts use True / Not true / Not needed and consequences Will / Won't / Can't judge, since they judge claims; arguments keep Valid. Each set is under its own question.
5. Sections 12, 13 (clock): carried critiques pause as arguments do; untested parts too. Section 15's six conditions are seven once B ships.
6. Corroboration stands on screen today in Show numbers. `corroboration` becomes "Holds up" / "עמידה במבחן", and `numberHelp.likelyRange`, `.testing`, `.combinedScore` lose the word in all languages; keys stay.
7. Section 5: the URL and "Examine" in the main key widen (17.4, 17.5). English says Check, then "examined" as the result; Hebrew uses one root, בחינה, for both.
8. Section 2, an argument's kinds: `isResearchArgument` in the interface means no `researchLink`; counts in the row are arguments and old critiques, plus questions, parts and consequences in their own place only.

### 17.10 Handoff to UX
Fixed: objects, words, places, one mark, what closes what, who sees what. Yours: the keys of the three places, the icons of Ask, Check this, part, consequence and blocked, how likely and unlikely differ beyond place, the width at which words give way to icons, the short names on a phone. Keys follow 16.13. Assumed, to confirm: the rows marked [assumed]; native reading of (?). Questions nobody answers have no deadline; a reminder is left for later.

**Colour (Tal, 2026-12-04).** Blue means a question, as in the main app (`--question`): the Ask key, the open-questions mark, the count in the work bar, the form and every question. Nothing else uses it.

## 18. Answered critiques, questions on the whole document, and leading people (2026-12-04)

Adds to section 17; where they differ, 18 holds. [assumed] = decided here, not in the approved changes. Keys are `researchMode.*`, in all seven language files. Mode off: nothing. Never on screen: premise, corroboration, evidence.

**Object changes**

| Concept (code) | EN / HE | Lives under | Life |
|---|---|---|---|
| Old critique (`researchIsAnswered`), one more end | Answered / קיבלה מענה | the improving wording | Waiting → Judged, or → Answered (passed, half), or → gone |
| Document question (`isDocumentQuestion`: evidence, `researchLink: question`, parent = the document) | Question about the whole document / שאלה על כל המסמך | document | No answer yet → Has answers; Deleted. Never closed, never a critique |
| Answer (`option`, parent = the document question) | Answer / תשובה | document question | as a proposed wording; never current, never earlier |
| Process note (`processNotes`: evidence, `researchLink: note`, parent = the document) | How we work / על דרך העבודה | document | Posted → Deleted |

All are written by the server only. Process notes and questions are never scored and never sent to the AI.

### 18.1 "This answers me"

- Only the critic, on the carried copy, after one confirmation that says what will happen.
- **It stood on the earlier wording** (examined there, and standing, when the key is confirmed; stored once): the copy stays, readable, with "Answered: the critic agrees" beside its label. The critic's word counts as one "No, not any more", so as a passed test at half credit, and fulfils "survived a critique". It no longer waits, so it stops pausing the period.
- **It had not stood, or was not examined**: the copy leaves, with what is under it. The earlier wording keeps its own.
- Others may still answer "Does it still apply?" and argue on it, and their answers count beside the critic's word [assumed]: one person's word does not close a question for all. It waits for nobody.
- **Absent** [assumed]: for a critic who proposed this improving wording, since nobody passes their own test. There is no undo; a critic who changes their mind writes a new critique.

### 18.2 Questions about the whole document

**Place.** A block above the first paragraph, under the work bar: heading, questions, one key. Blue (`--question`) for question and key only; answers look as proposals do.

0 Document
1   Questions about the whole document
1     Question: sentence, then one row: Answers (n) · Suggest an answer · [Delete]
2       Answer: sentence, then want it · holds up · Check this · Ask · [one mark] · tools
3         Is it right? / Can it hold? / What will happen?
1   Paragraph (as in 17.2)

- A closed question shows its leading answer under it, if its score is above 0. Opening shows all, leading first, the sort as for proposals. Newest question first; more than three behind "Show {n} more". One linked to is never behind it.
- **Answer = wording, minus the text.** Thumbs, three places, Ask, improve, carried critiques, blocked: the same. Absent: current text, differences, replacement steps, crown words about replacing, earlier wordings, "Close to replacing".
- Only the leading answer carries the crown. Nothing is decided by it; no deadline, no confirmation.
- **How it differs from a sentence's Ask.** Ask sits on a sentence: something in *it* is unclear, its answer becomes a new wording. This key is only in this block, always says "the whole document", and its answers compete beside one another. It has no "Turn into a critique", does not enter "Questions on your texts", and puts a mark on no sentence. Asking inside an answer is an ordinary Ask; answering that makes an improved answer.
- **States.** Empty, can write: the heading, one line and the key. Empty, can only read: the block is absent. Guest: the key goes to sign in and comes back here. Question without answers: "No answers yet" and the key. Loading: with the document. Not saved: the text stays, `notSaved`. Same answer: `duplicateAnswer` and a link. Frozen: reading only.
- **Who.** Ask and Suggest: whoever may propose a wording [assumed, for "may write"]. Reader: reads. The asker may answer, and judges the answers of others.
- **Delete.** Asker: while there is no answer. Admin: any; with answers the confirmation names how many go with it. Answer: as a proposed wording (author while nobody else evaluated or argued; admin any). Deleting the last answer returns "No answers yet". No editing.
- **Limits** [assumed]. Question: the length of an argument; 60 questions and process notes together per person and document, deleted ones too. Answers: as proposed wordings. Over a limit: `tooMany`, and the text stays.
- **Links.** `question=<id>` opens the question; `wording=<answer id>` opens its question, the answer and Check this. Argument and part links inside follow. Inside the page the question stands where a paragraph does (`paragraph=<question id>`). Closing or Back as in 17.2. Gone: `noLongerAvailable`, and the block.
- **Filters.** A question is one item beside the paragraphs. Waiting: something in its answers waits for me. Wanted, not holding up: one of its answers. Mine: my question or answer. Near: never. No match: the block is hidden; counts include it.
- **Next.** The block comes first in document order; inside, questions as shown, answers leading first, then 17.6. Evaluating never waits, as today. A question without an answer waits for nobody.
- **Emails.** New question, and each new answer with its question. Both follow 14: no votes, no names.

### 18.3 Suggest what would solve this

- A key on a critique that stands, is directly of a live wording or answer, and is not answered. Its row only; for anyone who may propose, its critic too.
- It opens the existing composer of that wording (`improvesOn`, same draft), with the critique quoted above the field. Post: to the new wording, where the critique is asked again.
- The field starts with the wording's text, so a placeholder cannot show there. The same words stand as one line under the quote, in place of `freshStart`; as a real placeholder when the field is emptied and in "Suggest an answer".
- Critique composer: the placeholder changes when Critique is chosen; for Strengthen it stays. No check that a number is there.

### 18.4 A later critique on an earlier wording

- When a critique placed directly on a wording first stands, it is copied to each live wording that improves that one, and to those that improve them, once each. Label, question, keys and counting: as other carried ones (17.4, 18.1).
- A critique that never stands is not copied. A copy stays even if its original falls later.
- Not copied: to one that already has it or its answered copy, to a replaced wording, from a replaced wording. Nothing can be added there. A copy that left by 18.1 is not copied back.
- It waits like any old critique, so it pauses a running period. No email: the critique itself was sent. Limits of the critic do not count copies.

### 18.5 Leading to the tools

**The line.** Under the wording's row, one slim line: one key and a close key.

| I press | Key | It opens |
|---|---|---|
| Thumbs down | What could go wrong? | Check this, What will happen?, the Add form open |
| Thumbs up | What must be true for this? | Check this, Can it hold?, the Add form open |

- **Appears** only when all hold: my press has just been saved as a new or changed evaluation; I may write; the wording is live and not mine; I have added none of that kind there; no form is open; no line was shown for this wording before. Never on load, from a link, or after taking a thumb back.
- **Goes** by its key, its close key, taking back or changing the thumb, leaving the paragraph, or another wording's line. Never by a timer.
- **Never again**: shown once per wording, per browser, whichever thumb. After three closings in one document with none used, no line appears in that document. Nothing is stored on the server [assumed].
- One on the screen in all: a new one replaces the old. It is announced politely and takes no focus.

**The main key.** When nothing waits, and I may write, the work bar's main key is "What could happen? To the next sentence".
- It goes through the sentences that have no consequence from anyone: answers that lead, then each paragraph's current wording, in document order; proposals not. Headings and empty paragraphs are skipped. The place opens with its empty line; the Add key has focus, and no form opens.
- One passed without adding is not offered again until reload. None left: `nothingWaits` and its tick, as today. If something starts to wait, "Check the next one" returns.
- It is the bar's usual key, not a second prompt; it is never counted.

### 18.6 How we work

- For "let us stop and check". An icon key with its name and a count in the first row of the work bar, after How it works. It opens a panel under the bar, closed on load; a second press, Escape or Back closes it. On a phone: the same, full width.
- The panel: one line of help, the one-field form (opened by its key), the list, newest first, all plain sentences with who and when. More than ten behind "Show {n} more".
- No thumbs, replies, checks, marks, waiting, filter, email or link of its own. Never near a sentence: paragraph notes ("הערות (ללא ניקוד)") are old comments on one paragraph, closed to writing; their name is not used here.
- Who: writing for researchers; guest to sign in; reader reads. Delete, with `confirmDelete`: author any time, admin any. Limits as in 18.2. Frozen: reading only.
- Empty: the line `noProcess` and the key; a reader with nothing to read does not see the icon key.

### 18.7 Screen inventory and flows

| Screen | Single job | Where | States |
|---|---|---|---|
| Questions about the whole document | Ask, find, compare answers | top of the document | 18.2 |
| Question, open | Choose between answers, add one | `?question=` | none · some · deleted |
| Answer, Check this | Judge one answer | `?wording=` | as 17.8 |
| Answered critique | Read what was passed | in Is it right? | answered |
| Lead line | Offer one tool | under a wording | shown · gone |
| How we work | Say something about the process | work bar panel | empty · list · frozen |

Flows (steps from the document): ask about the document 3 (key, write, Post). Suggest an answer 3. Judge an answer 2 (open the question, thumb). "This answers me" 2 from the critique. Solve a critique 3 from the critique. Use the line 3 (key, write, Post). Add a consequence from the bar 4. Write on the process 4 (icon, key, write, Post).

### 18.8 Labels (NEW)

| Key | EN | HE |
|---|---|---|
| answered | Answered: the critic agrees | קיבלה מענה: כותב הביקורת מסכים (?) |
| answersMeStood · answersMeGone | It stays here, marked answered · It leaves this sentence and stays on the earlier one | תישאר כאן ותסומן כמי שקיבלה מענה · תוסר מכאן ותישאר במשפט הקודם |
| docQuestions · hint.docQuestions | Questions about the whole document · Everyone can suggest an answer | שאלות על כל המסמך · כולם יכולים להציע תשובה |
| askDocument · askDocumentPlaceholder | Ask about the whole document · For example: majority or minority? | לשאול על כל המסמך · למשל: רוב או מיעוט? |
| noDocQuestions | A question that concerns the whole document? Ask it here | שאלה שנוגעת לכל המסמך? כאן שואלים |
| suggestAnswer · answerPlaceholder | Suggest an answer · Your answer. An example with numbers helps | להציע תשובה · התשובה שלך. דוגמה עם מספרים עוזרת |
| proposedAnswer · noAnswers | Answer · No answers yet | תשובה · אין עדיין תשובות |
| leadingAnswer · improveAnswer | Leading: {answer} · Improve this answer | מובילה: {answer} · לשפר את התשובה |
| duplicateAnswer · freshStartAnswer | This answer is already here · The new answer starts untested. Critiques that still stand will be asked again. | התשובה הזו כבר קיימת · תשובה חדשה מתחילה בלי בחינה. ביקורות שעומדות בעינן ייבחנו שוב. |
| deleteWithAnswers | Delete the question and its {n} answers | למחוק את השאלה ואת {n} התשובות |
| tooMany | You have written enough here | כבר כתבת כאן מספיק |
| carriedAnswer | Critique of an earlier answer | ביקורת על תשובה קודמת |
| relation.strengthen.answer · relation.critique.answer | Strengthens the answer · Critique of the answer | חיזוק של התשובה · ביקורת על התשובה |
| email.newDocQuestion · email.newAnswer | New question about the whole document · New answer | שאלה חדשה על כל המסמך · תשובה חדשה |
| solve · solveHelp | Suggest what would solve this · Change the text so it solves this. An example with numbers helps | להציע מה יפתור את זה · לשנות את הטקסט כך שיפתור. דוגמה עם מספרים עוזרת |
| critiquePlaceholder | What is wrong? An example with numbers helps | מה לא נכון? דוגמה עם מספרים עוזרת |
| lead.down · lead.up · lead.close | What could go wrong? · What must be true for this? · Close | מה עלול להשתבש? · מה חייב להיות נכון? · לסגור |
| lead.next · hint.leadNext | What could happen? To the next sentence · Nothing waits for you. These have no consequences yet | מה עלול לקרות? למשפט הבא · שום דבר לא ממתין לך. למשפטים אלה אין עדיין תוצאות |
| process · hint.process | How we work · Something about the way we work? No score | על דרך העבודה · משהו על הדרך שבה עובדים? בלי ניקוד |
| addProcess · processPlaceholder · noProcess | Write about how we work · For example: let us stop and check · Nothing written yet | לכתוב על דרך העבודה · למשל: בואו נעצור ונבדוק · עוד לא נכתב דבר |

### 18.9 Labels (CHANGED: they must fit an answer too, or are no longer true)

| Key | EN | HE |
|---|---|---|
| answersMeHelp | removed; `answersMeStood` / `answersMeGone` | הוסר |
| answersMeYes | Yes, it answers me | כן, זה עונה לי |
| evaluateQuestion | Do you want this? | האם זה רצוי בעיניך? |
| hint.for · hint.against | You want this. · You do not want this. | אתם רוצים את זה. · אתם לא רוצים את זה. |
| leads · hint.leads (answer: hint absent) | The leading proposal · unchanged | ההצעה המובילה · ללא שינוי |
| noArguments | No arguments yet. What would strengthen or criticise this? | אין עדיין טיעונים. מה יחזק או יבקר את זה? |
| ownWording · ownWordingCarried | Yours. Others evaluate it. · Yours. Others judge here | שלך. אחרים מעריכים. · שלך. אחרים שופטים כאן |
| improvedBy · backToArguments | There is an improvement: {wording} · All arguments here | יש שיפור: {wording} · כל הטיעונים כאן |
| filter · noMatch · showAllParagraphs | What to show · Nothing matches. · Show everything | מה להציג · אין מה להציג. · להציג הכול |
| hint.filter | Shows only these: {n} | מציג רק את אלה: {n} |
| numberHelp.combinedScore | Evaluation and holding up together. The highest proposal leads. | הערכה ועמידה במבחן יחד. ההצעה עם הציון הגבוה ביותר מובילה. |

Reused: `question`, `answerList` (Answers, with count), `ask`, `sort`, `sortLeading`, Post, Cancel, Delete, `confirmDelete`, `notSaved`, `showMore`, `noLongerAvailable`. `answer` (the verb on a sentence's question) is not used here.

### 18.10 Replaced, assumed, and handoff

- Replaces: 17.3 and 17.4 on "This answers me"; "nothing waits" (15, 17.4) keeps its tick only when the main key has no sentence to offer; 17.1 "questions on wordings and arguments only"; 17.8 "a place is not opened by itself" except by the line and the main key, which people press.
- Changes if wrong: 18.1 [assumed] lines; who may ask (18.2); browser memory (18.5); no email for process notes (18.6). Other apps must not list document questions, answers or notes; check this before building.
- UX decides: the look of the block, the line and the answered mark, icons, the widths at which words give way. Fixed: places, words, order, one line at a time, blue for questions only, targets and text fit for an 80-year-old at 200%.

## 19. Alternative papers under one question (2026-12-04)

Rules are those of the approved plan (lazy-fluttering-cosmos). [assumed] = not in the plan, decided here. Keys are `researchMode.docs.*`, in all seven language files. Mode off on the first document: nothing (19.5). Never on screen: option, statement, consensus, paper, version, alternative.

### 19.1 Objects, one name each

| Concept (code) | EN / HE | Statement | Life |
|---|---|---|---|
| Document (any one of them) | Document / מסמך | `option`, `isDocument`, parent = the question | Draft → Published; Deleted |
| Draft (`researchIsDraft`, `hide`) | Draft / טיוטה | same, hidden | its author only; edited in the editor |
| First document (`researchFirstDocumentId` absent; root of the family) | not named on screen | the existing document | as today; its settings and people serve all |
| Sister (`researchFirstDocumentId` = first id) | "another document" / "מסמך אחר" in actions only | option under the same question | Published → as any Research Mode document |
| The question they answer (mother question) | The question all the documents answer / השאלה שכל המסמכים עונים עליה | `question`, parent of all of them | Placeholder (text = title) → Worded, once |
| Evaluation of a document | as `researchMode.evaluation`: Do you want this? | standard `evaluations/{uid}--{docId}` | 0..1 per person; never by its author |

**Why "document", not "paper".** Sign says Document / מסמך on every screen: home, header, admin, sign/reject footer, §18 "the whole document". A sister opens at `/doc/{id}` with the same page. A second word for the same thing is a synonym defect, and נייר עמדה narrows it to position papers, while research documents are also rules, protocols, bylaws. "Paper" stays the owner's word in talk and plans only. "Version" / גרסה is taken by the version selector; "alternative" / חלופה and "proposal" / הצעה are retired or taken by wordings (§3).

**Why this name for the question, and how it differs from §18.** §18 "Questions about the whole document" are many, live *inside* one document, under the work bar, blue, with short answers. The mother question is one, stands *above* all the documents, answers are whole documents, and is never called "a question about". On screen it appears as its own sentence; the long label is used only where it must be named (the wording step, the list's screen-reader heading). It is never blue (blue = §18 and §17 questions) [assumed]. Its answers are never called answers.

Code and route follow the one name [assumed, see 19.7]: `/documents/{questionId}`; fields `researchFirstDocumentId`, `researchIsDraft`; folders `components/researchMode/documents/` and `lib/researchMode/family*.ts`; API `api/research/questions/[questionId]/documents` (list) and `api/research/documents/[documentId]/{family,draft,evaluation}` (the existing `api/research/documents/[documentId]` and `api/research/drafts` are other things).

### 19.2 Hierarchy and navigation

0 Document `/doc/{id}` (any of them; home of every role, as today)
1   Family line (above the title, only when 19.2a holds)
1   Title, work bar (+ Suggest another document key), §18 block, paragraphs (unchanged, §16)
1 All documents `/documents/{questionId}`
2   The question (heading)
2   Your drafts (author only, first)
2   Published documents, most wanted first
3     Open → `/doc/{id}` (depth 0 again)
2 Draft editor `/doc/{draftId}/admin/editor` + Draft bar (author only)

**a. Family line.** One calm line above the title: the question's text (one line on desktop, at most two on a phone, full on tap) and one key, "All documents ({n})". It is the document's parent shown as a breadcrumb, so it sits above, not among the work. Information look except the key (§16.13). Shown when the list holds anything more than this document for the reader: a second published document, or a draft of mine. n = published documents the reader can open. No position ("2 of 3"): position in a score order is a rank, and numbers are on request (19.7).

**b. With one document.** No line. Only the work bar's icon key "Suggest another document" (name read aloud and on hover, §16.5, 16.8), after "How we work". It is the only entry on the document page in every case; it always opens the dialog, never the list.

**c. The list.** Heading = the question's sentence. One primary action: "Suggest another document" (solid, one per place). Cards, one per document: title; who and when (Researcher n unless names are shown, §16.9); the first two lines of its text; the evaluation key (thumbs or five faces, §19.3d); "Open the document". The card of the document I came from says "You came from here" and stays in its place. My drafts stand first, under "Your drafts", each with Draft, "Edit the draft" and Delete; others never see them. Order: most wanted first, ties newest first; it is fixed while the page is open, as §5. No crown, no "leading", no winner words. "Show numbers" (existing) reveals each document's number in place.

**d. Back.** List → the document I came from: a back key "Back to {title}" at the top, and browser Back. Arrived on the list directly: back to the first document. Open a card → that document; its line leads back to the list. Editor → the list. Escape closes the dialog only.

**e. URLs.** `/documents/{questionId}`; `/doc/{id}` as today, all §5 parameters work in sisters. Sign-in keeps the full URL (§5).

### 19.3 Task flows (steps from the document)

**a. Suggest, the question needs wording** (4): Suggest another document key → step 1, "Which question do all these documents answer?", the AI draft in the field while "Writing a draft question" shows; edit, Continue → step 2, title, Continue → step 3, "How to start?": A copy of this document (its text only) / An empty page; "Create the draft" → the editor of the new draft. AI failed: the title in the field, with a line. Someone else worded it meanwhile: step 1 is replaced by their sentence and one line; my text is not saved [assumed].

**b. Suggest, question already worded** (3): key → title → how to start, Create the draft. The dialog shows the question on top, read-only. At the limit the key still opens the dialog, which says the limit and links to the list; nothing to fill.

**c. Edit and publish** (2 from the editor): the editor is Sign's own, with the Draft bar on top: "Draft. Only you see it." · Preview · Publish · Delete. Publish → one confirmation (who will see it, that it then changes only by proposed wordings, also for its author) → "Yes, publish" → the new document at `/doc/{id}`, Research Mode on, family line shown. No paragraph: Publish says what is missing and does nothing. Coming back later: list → my draft → Edit the draft (3 from the document).

**d. Evaluate from the list** (3 from the document: All documents, then one press; 2 on the list). Own document: `ownWording` "Yours. Others evaluate it.", no key. Guest: the key sends to sign in, back to the list. The list does not reorder until reload.

**e. Arrive by a link to a sister**: may open the first → the sister, with its line. Guest and the first is public → reads, line and list readable, keys send to sign in. No access → the existing private-document notice, as for the first. Deleted → the existing not-found page.

**f. Arrive at someone else's draft**: the existing not-found page, word for word as for a missing document. Nothing says a draft exists; this holds for the first document's admins too. Its author signed out: sign in, then the draft.

### 19.4 Screen inventory

| Component | Where | Single job | States |
|---|---|---|---|
| `FamilyLine` | `DocumentView`, inside `ResearchScope`, above the title row | Say which question this answers; lead to the list | absent (one document, mode off) · loading: absent until known, no jump in the title · shown · error: absent |
| `SuggestDocumentKey` | work bar, first row | Start a new document | researcher · guest → sign in · reader / frozen: absent |
| `SuggestDocumentDialog` | over the document or the list | Question (if needed), title, how to start | step 1-3 · AI writing · AI failed · question worded by another · at limit · saving · not saved (text kept, `notSaved`) |
| `DocumentsPage` | `/documents/{questionId}` | Compare and evaluate the documents | loading · one (only the first: one line and the primary key) · many · with my drafts · more than 10 (`showMore`) · error + Retry · no access (private notice) · mode off / unknown id (not-found) |
| `DocumentCard` | list | One document at a glance | published · mine (no key) · draft (mine only) · came from here · evaluated by me · reader (no key) |
| `DraftBar` | editor and the draft's own `/doc/` view | Say it is private; publish | draft · empty (Publish explains) · publishing · not saved |
| `DocumentEvaluation` | card | Do you want this? | thumbs (`for`/`against`) or five faces, by the question's `evaluationType`, anything else → faces |

Phone: the line wraps to two (question, then key); the dialog is full screen, one step at a time, Continue at the bottom; cards in one column, the evaluation key on its own line under the text; nothing needs hover. Desktop: the list keeps reading width (cards one column); the dialog is a panel. RTL: the back key's arrow and the line's order follow reading direction; thumbs and faces run as in §17.8 (bad to good in reading order, each with its word). 200% text wraps and cuts nothing.

### 19.5 Who sees what

| | Guest | Reader | Researcher | Author of a document | Admin of the first |
|---|---|---|---|---|---|
| Family line, list (published) | if the first is public | yes | yes | yes | yes |
| Suggest another document | sign in | absent | yes, 3 per question | yes, 3 | yes, 3 |
| Word the mother question | no | no | the first suggester only | | the same |
| Evaluate a document | sign in | absent | yes | not their own | yes, not their own |
| See a draft | no | no | no | own only | no |
| Edit text | no | no | Research Mode only | draft: editor; published: Research Mode only | Research Mode only |
| Delete | no | no | no | own draft any time; published as a wording (nobody evaluated or argued) [assumed] | any published one, with a confirmation [assumed] |

Mode off on the first document: no line, no key, the list is the not-found page, sisters open as documents whose mode was turned off (§5: turned-off notice, nothing deleted) [assumed]. Frozen first document: reading only, in all its sisters too [assumed].

### 19.6 Labels (NEW, `researchMode.docs.*`)

| Key | EN | HE |
|---|---|---|
| question | The question all the documents answer | השאלה שכל המסמכים עונים עליה |
| all · backTo · cameFrom | All documents ({n}) · Back to {title} · You came from here | כל המסמכים ({n}) · חזרה אל {title} · הגעת מכאן |
| suggest · hint.suggest | Suggest another document · The whole document should be different? Write another one. Others evaluate them all | להציע מסמך אחר · המסמך כולו צריך להיות אחר? אפשר לכתוב מסמך אחר. אחרים יעריכו את כולם |
| wordQuestion · wordQuestionHelp | Which question do all these documents answer? · Another document is suggested for the first time, so the question needs words. AI wrote a draft; change it as you like | על איזו שאלה עונים כל המסמכים האלה? · זו הפעם הראשונה שמוצע מסמך אחר, ולכן צריך לנסח את השאלה. ה-AI כתב טיוטה, ואפשר לשנות אותה |
| drafting · draftFailed · questionTaken | Writing a draft question · AI did not help this time. Here is the title to edit · Someone has just worded the question | כותבים טיוטה של השאלה · ה-AI לא עזר הפעם. הנה הכותרת לעריכה · מישהו ניסח עכשיו את השאלה |
| title · continue | Title of your document · Continue | כותרת המסמך שלך · להמשיך |
| start · startCopy · startCopyHelp · startEmpty | How to start? · A copy of this document · Its text only. Wordings, arguments and evaluations stay here · An empty page | איך להתחיל? · עותק של המסמך הזה · הטקסט בלבד. נוסחים, טיעונים והערכות נשארים כאן · דף ריק |
| create · limit | Create the draft · You have suggested {n} documents for this question. That is the most | ליצור טיוטה · הצעת כבר {n} מסמכים לשאלה הזו. זה המרב |
| draft · draftPrivate · yourDrafts · editDraft · deleteDraft | Draft · Draft. Only you see it · Your drafts · Edit the draft · Delete the draft | טיוטה · טיוטה. גלויה רק לך · הטיוטות שלך · לערוך את הטיוטה · למחוק את הטיוטה |
| preview · publish · publishConfirm · publishYes · publishEmpty | Preview · Publish · Everyone who can open "{first}" will see it. From then on it changes only by proposed wordings, also for you · Yes, publish · Add at least one paragraph first | תצוגה מקדימה · לפרסם · כל מי שיכול לפתוח את "{first}" יראה אותו. מכאן והלאה הוא ישתנה רק בנוסחים מוצעים, גם עבורך (?) · כן, לפרסם · צריך קודם להוסיף פסקה אחת לפחות |
| open · order · onlyOne | Open the document · Most wanted first · Only one document so far | לפתיחת המסמך · הרצויים ביותר תחילה · עד עכשיו יש מסמך אחד |
| face.1 to face.5 | Not at all · Rather not · In between · Rather yes · Very much | בכלל לא · לא ממש · באמצע · די כן · מאוד |
| email.newDocument | Another document was suggested | הוצע מסמך אחר |

Reused, unchanged: `evaluateQuestion`, `for`, `against`, `ownWording`, `showNumbers`, `showMore`, `signIn`, `notSaved`, `confirmDelete`, `noLongerAvailable`, Cancel, Retry. Not reused: the global `Publish` ("פרסם", imperative) and `Open` ("פתוח", an adjective in Hebrew).

### 19.7 Open IA risks, and where this departs from the plan

1. Evaluating a document and Sign's sign/reject of "the whole document" (footer, §15) are two judgements of one thing. Here evaluation lives only on the list cards; the footer stays. Watch whether people take one for the other.
2. A sister's creator is its Sign `creatorId`, so today's checks would make the author its admin (settings, mode switch, delete), against "changes only the Research Mode way". The admin fallback must give sisters the first document's admins only, and drafts none [assumed].
3. One switch for the family: settings, frozen and mode off are read from the first document; a sister's own admin page must not drift from it.
4. Up to 3 per researcher can make a long list; v1 has order and `showMore` only. A "Mine" filter or search if a family passes about 20.
5. Departures: "paper" in UI, route `/papers/`, fields `researchPaper*` and folder `papers/` become "document" (19.1); "paper 2 of 3" becomes "All documents ({n})" (19.2a); the plan's "Suggest another paper in the document menu" is a work-bar icon key, since Research Mode's document-wide place is the work bar (§5).
