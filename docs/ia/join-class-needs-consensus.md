# Class: Needs game, rating with faces and the consensus score — IA spec

Status: draft
Date: 2026-12-27
Supersedes: in `join-class-needs-game.md` only: step 8 (Compare), the Results content, the row for step 7 in §6.1, the rows for steps 7 and 8 in §6.5, and screens S8, S9. Everything else in that spec stands (steps 1 to 6, clock, bar, late path, loading rule, title rule, group = table).
Brief: Tal, 2026-12-27, after a real class (31 students, 15 groups of two). Read in code: `packages/shared-types/src/models/classroom/needs/*`, `functions/src/classroom/needs/{steps,compare,proposals,actions,ai}`, `apps/join-class/src/lib/{needs,userEvaluations.ts}`, `lib/locales/{needs,needsTeacher,allProposals}/he.ts`, `packages/shared-types/src/utils/consensusCalculation.ts`, `apps/mass-consensus` (sets of 6, a "more" button, no numbers while rating).

## 0. Why, and what changes

In the real game each proposal was judged by 4 to 7 students. The scores were no wider than chance; one student moved the winner from place 1 to place 6. Jokes reached the comparison. Many students finished in under a minute. A group wrote a better text and never sent it.

Decided by Tal (fixed):
1. Groups stay as they are. No joining of groups.
2. Compare is replaced by **Rating**, as in Mass Consensus: each student gets a first set of about 5 proposals of other groups and rates each with five faces. Finishing the first set is the minimum for everyone. "More" hands out further proposals until none are left or time ends. The least-rated proposals are handed out first. Never the student's own group's.
3. Students see no scores and no counts while rating.
4. The faces are -1, -0.5, 0, 0.5, 1. The score is the Freedi consensus score (`calcAgreement`), not a new formula. This replaces the brief's older rule "no like/dislike in this game".
5. A proposal with no concrete step does not reach the class. It goes back to its group (AI check, and the teacher's existing hide).
6. No forced winner when the top scores are close: the class sees the leading proposals and talks.
7. The number on the big screen is the students' own score. The AI's percent is private feedback for a group only.

How this answers "students joke": a joke does not enter (5); if it enters, many faces sink it and one student cannot lift it; every proposal gets about the same number of ratings, so the luck of the deal is gone; nobody rates their own group's proposal.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Student | Read other groups' proposals and say honestly how good each is for them | Any score, count of faces or another student's rating before Results; which group wrote a proposal before Results; their own group's proposal among those to rate |
| Group whose text was returned | Understand why and fix it while there is time | The AI's answer for another group |
| Latecomer | Same as in the base spec, then rate | The same |
| Teacher (her screen is the projected screen) | See that every proposal gets enough ratings and who is still rating; hide a bad text | Who gave which face, ever. Proposal texts with group names on the stage before Results (they are behind "מה כתבו") |
| The class at the projector | Progress while rating; at Results, the class's own scores | Scores or face counts before Results |

## 2. Object model
| Object | Meaning | Cardinality | Lifecycle |
|---|---|---|---|
| Group proposal (changed) | One text per group | 0..1 per group | draft → sent → **returned ("not a proposal yet")** or in play → final when writing ends → hidden by the teacher (any time) |
| Entry check (new) | The AI's yes/no: is there at least one concrete step (who does what) | 1 per sent version | fresh → stale when the text changes; a failed check lets the text in, marked for the teacher |
| Proposal check (kept, now private) | Which needs the text answers | as today | Shown only to the group, never on the stage |
| Set (new, no label on screen) | The proposals handed to a student at one time: 5 | 1..n per student | dealt on request → all rated → next set |
| Rating (new) | One student's face for one proposal: -1, -0.5, 0, 0.5, 1 | 0..1 per student per proposal; never for the own group's | none → saved → changed (until time ends) → locked |
| Consensus score (new) | The Freedi score of a proposal from its ratings | 1 per ranked proposal | absent while rating → computed on entering Results |
| Ranked proposal | A proposal with enough ratings to get a score | — | not enough ratings / ranked |
| Leading proposals (new) | The top proposals when the first is not clearly ahead | 0, or 2 and more | computed with Results |
| Results (changed) | Scores, one winning proposal or the leading proposals, the class goal, the talk question | 1 per game | as today |
| Retired for new games | Comparison, placement, per-student letters א ב ג, place, need champion, AI percent on the stage, talk need from the AI | | Old games keep them (§6.7) |

**Mapping onto the Statement tree.** Unchanged: a group proposal is the operational doc `classGroupProposals/{tableId}`, not a Statement (base spec §2, architecture 2.6). Ratings are **not** `evaluations` documents, although the classic game writes them so (`userEvaluations.ts`): an evaluation doc is readable by the class and carries the evaluator, and its trigger writes a live consensus onto a doc that phones read. Both break "no numbers while rating". Proposed for the architect: `classProposalRatings/{mainId}--{uid}`, owner-only: the sets dealt (opaque key + text) and `ratings` (key → value). The server sums and calls the shared `calcAgreement(sum, sumOfSquares, n, N)` on entering Results. Same formula, same file, no copy.

**Consensus inputs.**
- n = students who rated this proposal (ratings of a hidden proposal, or of one's own group's, do not count).
- N = students in the game (`statementSettings.studentCount`, the server's count of students who joined) minus the members of the group that wrote the proposal. Not the planned class size (`classSize`, default 40): it would lower every score in a class of 25.
- Turnout per proposal is partial (a third of the class at the minimum), so the formula's confidence penalty applies. Because sets are dealt least-rated first, n is almost equal for all proposals, so the penalty is almost equal too.
- Results show n and N next to every score (the formula's own integrity note).

## 3. Labels
Keys go in `apps/join-class/src/lib/locales/needs/{he,en,ar,de,es,fa,nl}.ts` (student and shared) and `locales/needsTeacher/{same 7}.ts` (teacher only), read with `t()`. The planning row is in `locales/needsEditor/{same 7}.ts`. (?) = Hebrew to check.
| Concept | EN label | HE label | i18n key | Route | Code type | Synonyms to retire |
|---|---|---|---|---|---|---|
| Step 8 | Rating | דירוג | NEW `step.rate` | — | step key and type `rate`, part `rate` | השוואה (`step.compare`, kept only for old games), הצבעה |
| Rating (the act) | Rate each proposal | דרגו כל הצעה | NEW `needs.rate.lead` (same words as `allProposals.instruction`) | — | `ratings` | לייק, ציון, הערכה |
| The question on the card | How good is this proposal for what matters to you? | עד כמה ההצעה הזאת טובה למה שחשוב לכם? (?) | NEW `needs.rate.question` | — | — | — |
| Five faces | Liked · Quite liked · Neutral · Quite disliked · Disliked | אהבתי · די אהבתי · נייטרלי · די לא אהבתי · לא אהבתי | existing `evaluation.like`, `.half_like`, `.neutral`, `.half_dislike`, `.dislike` | — | 1, 0.5, 0, -0.5, -1 | — |
| My needs (reminder) | What matters to me | מה שחשוב לי (?) | NEW `needs.rate.my_needs` | — | `NeedChoice` | — |
| More | {{n}} more proposals | עוד {{n}} הצעות | NEW `needs.rate.more` | — | — | "סבב" (it is the speaking round), "קבוצה" for a set |
| Progress | You rated {{n}} of {{m}} | דירגתם {{n}} מתוך {{m}} | NEW `needs.rate.progress` | — | — | — |
| Rated, folded | You rated {{n}} | דירגתם {{n}} | existing `rate.rated_group` | — | — | — |
| First set done | You can change a face until time ends | אפשר לשנות פרצוף עד שהזמן נגמר (?) | NEW `needs.rate.open` | — | — | — |
| All rated | You rated all the proposals. Waiting for the results | דירגתם את כל ההצעות. מחכים לתוצאות | NEW `needs.rate.done` | — | — | `needs.compare.done` |
| Time over | Time is up. Waiting for the results | הזמן נגמר. מחכים לתוצאות | NEW `needs.rate.over` | — | — | — |
| Handing out | Handing out proposals | מחלקים הצעות | existing `needs.compare.dealing` | — | part `dealing` | — |
| Rating not saved | The rating was not saved. Trying again | הדירוג לא נשמר. מנסים שוב | NEW `needs.rate.retrying` | — | — | — |
| Too few to rate | Not enough proposals to rate | אין מספיק הצעות לדירוג | NEW `needs.rate.too_few`; teacher: CHANGED text of `needs.refusal.too_few_proposals` | — | — | `needs.compare.too_few` |
| Not a proposal yet (Tal: "not an idea yet") | Not a proposal yet: a real step is missing. What exactly will be done? | עוד לא הצעה: חסר צעד ממשי. מה בדיוק עושים? (?) | NEW `needs.ours.not_yet` | — | `entry: 'returned'` | "רעיון" (retired in the base spec: one noun, הצעה) |
| Own text is out | Your proposal did not enter the rating | ההצעה שלכם לא נכנסה לדירוג (?) | NEW `needs.rate.ours_out` | — | — | — |
| Unsent changes | There are changes you did not send | יש שינויים שלא נשלחו (?) | NEW `needs.ours.unsent` | — | — | — |
| Latest text will count | When time ends, the class gets what is written here | כשהזמן נגמר, הכיתה מקבלת את מה שכתוב כאן (?) | NEW `needs.ours.latest_counts` | — | — | — |
| New text cannot count | The new text is too long, so the class gets the one you sent | הנוסח החדש ארוך מדי, אז הכיתה תקבל את מה ששלחתם (?) | NEW `needs.ours.latest_too_long` | — | — | — |
| AI feedback (private) | Answers {{n}} of {{total}} needs | עונה על {{n}} מתוך {{total}} צרכים | existing `needs.ours.answers` | — | `ProposalCheck` | `needs.ours.match` "התאמה של {{p}}%" (a percent reads as a grade) |
| Consensus score | Agreement score | ציון הסכמה (?) | NEW `needs.results.score` | — | `score` | ניקוד, כיסוי, אחוז |
| Who rated | {{n}} of {{N}} rated | {{n}} מתוך {{N}} דירגו | NEW `needs.results.rated` | — | `n`, `N` | — |
| Not ranked | Not enough ratings | אין מספיק דירוגים | NEW `needs.results.too_few` | — | `ranked: false` | — |
| Leading proposals | The leading proposals | ההצעות המובילות | NEW `needs.results.leading` | — | `leadingIds` | מקום ראשון משותף, תיקו |
| Ours is leading | Your proposal is one of the leading proposals | ההצעה שלכם בין ההצעות המובילות | NEW `needs.results.ours_leading` | — | — | `needs.results.place` "מקום {{n}} מתוך {{total}}" |
| One clear proposal | The winning proposal · Your proposal won | ההצעה המנצחת · ההצעה שלכם ניצחה | existing `needs.results.winner`, `.won` | — | `winnerIds` | — |
| No agreement | The class does not agree on any proposal yet | הכיתה עוד לא מסכימה על אף הצעה (?) | NEW `needs.results.none` | — | — | `needs.results.no_winner` |
| Class goal | Class goal: one proposal the class agrees on · Reached · Not yet | יעד הכיתה: הצעה אחת שהכיתה מסכימה עליה (?) · הושג · עוד לא | CHANGED text of `needs.stage.goal`, `needs.results.reached`, `.not_reached` | — | NEW `rules.goalScore` | "% מנקודות הצרכים"; `rules.goalShare` (old games only) |
| Talk question | Question for the talk: what should change so that more of us agree? | שאלה לשיחה: מה צריך להשתנות כדי שיותר מאיתנו יסכימו? (?) | CHANGED text of `needs.results.talk`, `.talk_label` | — | — | `needs.results.talk_question`, `.champions`, `.champion` (old games only) |
| Teacher: status line | {{k}} of {{n}} rated their first proposals · every proposal has at least {{j}} ratings | {{k}} מתוך {{n}} דירגו את ההצעות הראשונות · לכל הצעה לפחות {{j}} דירוגים (?) | NEW `needs.status.rated` | — | — | `needs.status.compared` |
| Teacher: who is missing | Waiting for the rating of: · Everyone rated | מחכים לדירוג של: · כולם דירגו | NEW `needs.stage.not_rated`, `.all_rated` | — | — | — |
| Teacher: stage lines | Everyone alone, on their own phone · Nobody gets their own group's proposal | כל אחד לבד, בטלפון שלו · אף אחד לא מקבל את ההצעה של הקבוצה שלו | NEW `needs.stage.rate_how`; existing `needs.stage.compare_fair` | — | — | `needs.stage.compare_how`, `needs.compare.question` |
| Teacher: same face | {{k}} students gave every proposal the same face | {{k}} תלמידים נתנו אותו פרצוף לכל ההצעות (?) | NEW `needs.stage.same_face` | — | — | — |
| Teacher: groups to look at | {{k}} groups: not a proposal yet · {{k}} groups with unsent changes | {{k}} קבוצות: עוד לא הצעה · {{k}} קבוצות עם שינויים שלא נשלחו (?) | NEW `needs.status.returned`, `.unsent` | — | — | `needs.stage.best`, `needs.stage.answered` |
| Teacher: ratings of one proposal | {{n}} ratings | {{n}} דירוגים | NEW `needs.sheet.ratings` | — | — | — |
| Teacher: put back / hide | Put the proposal back for the class / Hide the proposal from the class | החזרת ההצעה לכיתה / הסתרת ההצעה מהכיתה | existing `needs.sheet.show_proposal`, `.hide_proposal` | — | `hiddenAt` | — |
| Step popups | New text for Rating and Results | (to write, in the teacher's voice) | NEW `needs.peek.rate.body`, `needs.peek.back.rate`; CHANGED `needs.peek.results.body`, `needs.peek.groupProposal.body`, `needs.peek.back.groupProposal` | — | — | "לא ציון ולא לייק" (`needs.peek.compare.body`) |
| Planning row | Rating | דירוג | `needsEditor` step row for `rate` | — | — | השוואה in new plans |

Rules behind the table:
- **דירוג is rating with faces**, as everywhere in Class ("דרגו כל הצעה"). The base spec kept the word free for exactly this.
- **A set has no name on screen.** The student sees proposals and a button "עוד {{n}} הצעות".
- **No shared handle for a proposal while rating.** No number, no letter, no group name on a card: a number the whole class sees lets students call out "give 7 a sad face". From Results on, a proposal is called by its group's name.
- **קבוצה** stays the only word for who writes, at any size. With groups of two the screen still says קבוצה, not זוג: one group may have three.
- Keys that stay only for old games are not deleted from the 7 files.

## 4. Hierarchy (per role)
Step order of a new game (unchanged but for step 8): waiting, opening, side, tables, (guiding, when the plan has question rounds), needs, needsPick, groupProposal, **rate**, results.

Role: student (home = `/m/:mid`; only the changed nodes)
```
0 /m/:mid   The current step
1   Step 7 Group proposal: ideas round › our proposal, with: not a proposal yet · unsent changes
1   Step 8 Rating: what matters to me (reminder) › proposals to rate › more › all rated
1   Step 9 Results: the class's result › our proposal's score
```
Role: teacher (home = `/t`)
```
0 /t
1   /t/plans/:planId
2     /t/:mid                 Game screen = projector: stage + navigation bar
3       Step popup
3       /t/:mid/table/:n      One group: text, state (sent / not a proposal yet / unsent changes / hidden), ratings so far (count only), hide or put back
3       /t/:mid?view=texts    "מה כתבו" (teacher only): every proposal with its group and how many ratings it has
```
Depth stays 3.

## 5. Navigation model
- **Global (teacher):** the bar is unchanged. The circle of step 8 is "דירוג". Its popup refuses with "אין מספיק הצעות לדירוג" when fewer than 2 proposals are in play; the big button is then "מעבר ישר לתוצאות" (existing). The Results popup refuses when no rating exists (existing key `needs.refusal.no_comparison`, new text).
- **Global (student):** none, as today.
- **Local (student, step 8):** one growing list. Proposals not yet rated first; rated ones fold under "דירגתם {{n}}" and can be opened to change a face. The button "עוד {{n}} הצעות" appears when every proposal in hand is rated.
- **Contextual (teacher):** group card → group sheet → hide / put back. During Rating the stage shows numbers and names only; texts with group names are in "מה כתבו" (the private door, existing).
- **Back paths:** as today. §6.5 says what a back move keeps.
- **Deep links and URL shape:** no new route. `/m/:mid`, `/t/:mid`, `/t/:mid/table/:n`, `/t/:mid?view=texts`.

## 6. Task flows
### 6.1 Timer rule (replaces the rows of steps 7 and 8 in the base spec §6.1)
| Step (seconds) | When the clock ends |
|---|---|
| 7 Group proposal (round + write 480) | **The latest text counts.** If the draft differs from what was sent and it can be sent (not empty, within the word limit, passes the language check), the server takes the draft as the final version. If it cannot, the last sent version stands and the group's phone says why. Never sent and the draft cannot be taken: no proposal. Then the entry check runs once on every final text: "not a proposal yet" stays out of Rating. A check that fails or is late lets the text in and marks it for the teacher |
| 8 Rating (handing out, then 300) | Step 9. Saved ratings count. A proposal in hand that got no face is "not rated": it is not a zero. The list becomes read-only |
| 9 Results | As today: nothing moves |

### 6.2 Rating rules (the server hands out; a phone never chooses)
- **Set size 5** (`rules.rateBatch`), or all the others when the class has fewer. MC uses 6 for shorter texts; these are up to 45 words.
- **Least-rated first.** A set is the 5 proposals this student has not seen that have the fewest ratings so far; ties by chance. Never the student's own group's (the group at that moment). A set is made when it is asked for, not in advance, so a hidden proposal or a latecomer needs no new deal.
- **The minimum is the first set.** The stage counts who finished it and names who did not. Nothing blocks a student who stops: the clock moves the class.
- **More only after the set in hand is rated.** No skipping a proposal by asking for more. "More" stays until nothing is left.
- **A face can be changed** until time ends.
- **After rating, a student sees their own face and their progress. Nothing else.** No score, no counts.
- **Enough ratings to be ranked** (`rules.minRatings`): at least a fifth of the class, and never fewer than 3 (31 students → 7). With 30 students and 15 proposals the first sets alone give each proposal about 10 ratings. A proposal under the line is shown at Results as "אין מספיק דירוגים", with no score.
- **Group size (`tableSize`):** 2 → about 15 proposals; a student sees 5 to 14 of them. 3 → about 10; 5 to 9. 4 and more → 7 or fewer; the first set is all or nearly all, and "more" may never show. 2 proposals in play: each student rates the other one. Fewer than 2: no Rating.
- **Read time:** a face is accepted only after the proposal was on screen a few seconds (`rules.readSeconds`, proposed 3). Ten students finished the old step in under a minute.
- **Same face for everything** (5 or more proposals, one face): counted as it is. The stage shows how many students did so (a number, no names), for the teacher to say a word.

### 6.3 Role: student
Task: send a real proposal (step 7; 3 actions: write, check, send)
1. S7b — the pen holder writes. Any change after a send shows "יש שינויים שלא נשלחו" and makes "שליחת ההצעה שלנו" the main action again.
2. S7b — send. If the entry check says no: "עוד לא הצעה: חסר צעד ממשי. מה בדיוק עושים?" The text stays open; a new send is checked again.
3. S7b — in the last 30 seconds the screen says which text the class will get: "כשהזמן נגמר, הכיתה מקבלת את מה שכתוב כאן", or "הנוסח החדש ארוך מדי, אז הכיתה תקבל את מה ששלחתם".

Task: rate (step 8; 5 taps for the minimum; 1 tap per extra set and 1 per proposal after it)
1. S8 — "מה שחשוב לי": my 3 needs, read-only, in my order. Under it the first 5 proposals.
2. S8 — tap a face on each.
3. S8 — "עוד {{n}} הצעות"; repeat.
4. S8 — "דירגתם את כל ההצעות. מחכים לתוצאות", or the clock ends.

Task: read the result (step 9; 0 taps)
1. S9 — the class's result, then "ההצעה של {{group}}": its agreement score, how many rated, how the five faces split.

### 6.4 Role: teacher
Task: run Rating (0 presses)
1. Stage — the status line, the list "מחכים לדירוג של:" (names of students who did not finish their first set, as in the pick step), and the same-face count.
2. Stage — the clock ends; Results open.

Task: see how many ratings each proposal has (1 press): "עוד" → "מה כתבו" → each proposal with its group and "{{n}} דירוגים".

Task: take out a bad text (3 presses)
1. Stage or "מה כתבו" — open the group.
2. Group sheet — "הסתרת ההצעה מהכיתה". From that moment it is handed to nobody, leaves every phone's list, and its ratings do not count. "החזרת ההצעה לכיתה" undoes all three: its ratings count again and, being the least rated, it is handed out first.

Task: let in a text the AI returned (3 presses): group sheet → the state "עוד לא הצעה" → "החזרת ההצעה לכיתה". The teacher's word beats the AI's, both ways.

### 6.5 Going back after students acted (replaces rows 7 and 8 of the base spec)
| Back to | Kept | Open again | Restarts or becomes invalid |
|---|---|---|---|
| 7 Group proposal | Texts, versions, all ratings | Pen, check, send | Only a proposal whose text changes loses its ratings; on re-entry it is new to everyone and is handed out first. Other proposals keep theirs |
| 8 Rating | Ratings, sets in hand | Faces, "more" | Results leave the phones and are computed again on re-entry to 9 |

### 6.6 Other cases
- **Latecomer at step 8:** side, my 3 needs, seated (base spec), then a first set that leaves out the new group. Counts in N from the moment of joining.
- **A student moved to another group during Rating:** a face already given to what is now their own group's proposal does not count.
- **A group with no proposal, or a returned one:** its members rate like everyone. Their screen says "ההצעה שלכם לא נכנסה לדירוג" once, above the list.
- **A phone that left:** its ratings stay. It still counts in N, so the score is a little more careful, never higher.
- **A text that only repeats the needs' words:** the entry check asks for a step, not for the needs' words (prompt work for the architect). The teacher's hide is the second guard, the class's faces the third.
- **Sides:** this method does not read them. Only 1 of 31 sides was saved in the real class; that harms the mixing of groups (base spec, step 4) and needs its own fix.

### 6.7 Results rules
- **Order:** ranked proposals by consensus score, highest first. No place numbers on any screen.
- **Too close to call (plain words):** the first proposal is the winning proposal only when its score is above the second's by more than the threshold. If not, every proposal within the threshold of the first is a **leading proposal**; they are shown together, as equals, and the class talks about them. The threshold is open (§9, Q1).
- **No agreement:** the best score is 0 or below. Nothing is "leading"; the screen says "הכיתה עוד לא מסכימה על אף הצעה" and the talk question follows.
- **Class goal:** reached when the best score is at or above `rules.goalScore` (proposed 0.3). It no longer reads the AI.
- **Need champions:** retired. From sets, a need would get 5 or fewer ratings per proposal: the same noise this change removes.
- **Talk:** the winning or leading proposals stay on the stage with their face splits, next to the class's needs by points (existing `needs.priority.title`). The talk question is fixed text.
- **Old games:** results carry `basis`. `comparison` and `none` open the old Results screen (place, champions, AI goal), unchanged and read-only. New games write `basis: 'consensus'`. A game doc already created keeps the plan written in it, so a game that is running at release finishes the old way; a game started after it gets step `rate`.

### 6.8 Time budget
The real game took 34 minutes; a lesson is 35 to 40. Rating keeps Compare's 300 seconds, so the plan's total does not change. The entry check adds no screen time: it runs with the send. Nothing has to get shorter. If a minute is needed: step 9's clock (300) moves nothing and can read 180.

## 7. Screen inventory
The title rule and the loading rule of the base spec hold for every row.
| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| S7b Our proposal (changed) | `/m/:mid` | Write, check and send one text | As today | As today | Need check failed (as today); entry check failed: sent as it is; **not a proposal yet**: the line, text stays open; send failed: queued | Not the pen holder: reads the live text and the same state lines | "נשלח. אפשר עוד לשפר"; on any change after it "יש שינויים שלא נשלחו"; last 30 s: which text the class gets; after time: read-only, showing the text that counted |
| S8 Rating (replaces Compare) | `/m/:mid` | Rate the proposals in hand, ask for more | Fewer than 2 proposals in play: "אין מספיק הצעות לדירוג" | "מחלקים הצעות" while the first set comes; a later set: the list stays, the button waits | A face not saved: stays lit, "הדירוג לא נשמר. מנסים שוב"; a set that does not come: retries by itself, the rated list stays usable; a proposal hidden meanwhile: leaves the list | Time over: read-only with own faces, "הזמן נגמר. מחכים לתוצאות". Own text returned: the one line above the list | First set in hand: progress "דירגתם {{n}} מתוך {{m}}". First set done: "עוד {{n}} הצעות" and "אפשר לשנות פרצוף עד שהזמן נגמר". All rated: "דירגתם את כל ההצעות. מחכים לתוצאות" |
| S9 Results (changed) | `/m/:mid` | See what the class agreed on and how our proposal did | No group (late at 9): the class's result only. Group with no proposal in play: the class's result and one line why | "מחשבים תוצאות" | Results missing: retries by itself | — | One of: the winning proposal · the leading proposals · no agreement yet. Then our proposal: score, "{{n}} מתוך {{N}} דירגו", face split, or "אין מספיק דירוגים". Old game: the old screen |
| T7 Stage, step 7 (changed) | `/t/:mid` | Show how many groups are ready | 0 sent | Numbers "…" | — | — | "{{k}} מתוך {{n}} קבוצות שלחו", "{{k}} קבוצות: עוד לא הצעה", "{{k}} קבוצות עם שינויים שלא נשלחו" (numbers; her cue for "+ דקה"), the class goal line. The AI percent and "ההצעה הטובה בכיתה" are gone |
| T8 Stage, step 8 (replaces Compare) | `/t/:mid` | Show that the class is rating and who is not | Fewer than 2 in play: the reason and "מעבר ישר לתוצאות" | "מחלקים הצעות" | Counts not read: "…", the clock still runs | — | The two stage lines, the status line, "מחכים לדירוג של:" with names, "כולם דירגו" when none, the same-face count. Never a text, a score or a face count |
| T9 Stage, step 9 (changed) | `/t/:mid` | Give the class its result and start the talk | No ranked proposal: "אין מספיק דירוגים" and the talk question | "מחשבים תוצאות" | Results missing: retries | — | Winning proposal, or leading proposals as equals, or no agreement; each with group name, text, score, n of N, face split; the class goal reached or not; the talk question; the other proposals below by score; unranked last. Old game: the old stage |
| T-group One group (changed) | `/t/:mid/table/:n` | Fix one group; hide or put back its text | No text yet | Names pending | Hide failed: says so, nothing changes | — | State: sent / not a proposal yet / unsent changes / hidden; during Rating "{{n}} דירוגים", no score |
| T-texts What they wrote (changed) | `/t/:mid?view=texts` | Teacher-only reading of all proposals | "עוד לא כתבו" | List pending | — | The warning that a projected screen shows this page (existing) | Each proposal: group, text, state, "{{n}} דירוגים". From Results: the score too |
| T-peek Step popup | over `/t/:mid` | As today | — | — | The refusals of §5 | — | — |

## 8. Findability
- **Proposals on a phone (up to 14 cards of 45 words).** One list, no search. First: not yet rated, in the order handed out. Then: rated, folded under "דירגתם {{n}}", newest first. "מה שחשוב לי" stays reachable at the top for the whole step.
- **Stage at Results (up to 15 proposals).** Winning or leading first; then the rest by score; then "אין מספיק דירוגים". Hidden ones are not listed.
- **"מה כתבו".** Proposals by table number; during Rating also a sort by fewest ratings, so a proposal that lags is on top.
- **"מחכים לדירוג של:".** Names in the roster's order; only those who did not finish the first set, so the list shortens by itself.

## 9. Open questions and assumptions
For Tal, most blocking first:
- **Q1 Too close to call: the threshold.** A fixed gap (proposed 0.1 on the -1 to 1 scale)? Or the rule "the first's score must be above the second's plain average"?
- **Q2 A round to improve after seeing others?** Option A: no new step. The class talks about the leading proposals at step 9; a teacher with time presses "שלב אחורה" to step 7, groups improve, and only changed texts are rated again (§6.5). Option B: a fixed 3-minute "שיפור ההצעה" round after Rating, then a second, short Rating: about 6 more minutes, over the lesson's time. **Recommended: A** for the first classes; B after we see that Rating works.
- **Q3 A divided class.** The shared score subtracts only the doubt from who did not rate. A proposal that half love and half hate can score like one that everybody finds "ok". With sets the doubt is real but about equal for all proposals, so it does not separate them. The formula is shared by all apps and is not changed here. Until Tal decides, Results always show the face split, so a divided proposal is visible.
- **Q4 Class goal:** which score means "the class agrees" (proposed 0.3)?
- **Q5 Need champions and the "hardest need" question are retired.** OK?
- **Q6 The score on the big screen:** the word "ציון הסכמה"? Shown from -1 to 1, or from -100 to 100?

Assumptions: A1 set size exactly 5. A2 N = students who joined, minus the proposal's group. A3 enough ratings = a fifth of the class, at least 3. A4 a read time of about 3 seconds before a face counts. A5 same-face students are counted; the stage shows only how many. A6 the latest text counts at time-end when it can be sent; a text is never cut. A7 a failed entry check lets the text in. A8 the teacher's put-back beats the AI. A9 no number or letter on a proposal while rating. A10 the AI's need coverage stays on the group's phone as "עונה על n מתוך total צרכים", without a percent. A11 the planning screen's "יעד הכיתה" field (a percent today) changes meaning with Q4; that row of `join-class-game-planning.md` must be updated.

Not checked: whether `studentCount` counts twice a phone that came back with a new identity (it would lower every score a little); how the entry check behaves on real texts (test on invented sentences first, then on the first classes, as in Phase 0).

## 10. Handoff to UX
Fixed by this spec, build against it as written:
- **Steps and order:** §4. Step 8 has key and type `rate`, parts `dealing` (untimed) and `rate` (300 s). Circle name "דירוג".
- **Rating rules:** every line of §6.2: sets of 5, first set = the minimum, least-rated first, never the own group's, more only after the set in hand is rated, faces changeable until time ends, nothing about others' ratings before Results, no shared handle on a card.
- **Timer-end rules:** §6.1, with the latest-text rule.
- **Proposal states and where each shows:** sent, not a proposal yet, unsent changes, hidden (S7b, T7, T-group, T-texts).
- **Screens and states:** every cell of §7. The stage at step 8 never shows a text, a score or a face count.
- **Results:** §6.7: no places; winning, leading or no agreement; always n of N and the face split; old games open the old screens by `basis`.
- **Back moves:** §6.5.
- **Labels and keys:** every row of §3, in all 7 language files of the folder named there. Only Hebrew marked (?) may change, after a native read; the key stays.
- **Numbers that are settings, not constants:** `rateBatch` 5, `minRatings`, `readSeconds`, `goalScore`, and the too-close threshold (Q1).

Yours to decide: how five 45-word cards and five faces fit a phone; how "מה שחשוב לי" stays in view without taking the screen; how a rated card folds and reopens; how the read time is felt without looking broken; how the last-30-seconds line about which text the class gets is made impossible to miss; how the score is drawn for 13-year-olds (number, bar, faces) and how a negative score looks; how the face split is drawn; how leading proposals look as equals (not by colour alone); how "not a proposal yet" reads as help and not as a fail; the RTL order of the five faces (keep the rule Class already has).
For the ethics pass (`ethical-ux-psychologist`): showing every group its score in front of the class; the list of names of who has not rated yet; the same-face count.
