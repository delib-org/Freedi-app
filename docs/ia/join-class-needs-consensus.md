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
8. **Students help groups improve.** While rating, a student can mark which need a proposal misses. Then every group gets its proposal back for about 2 minutes with what the class marked, without names and without scores, and may rewrite and send it again. Then rating continues. A changed text starts with no ratings and is handed out first; an unchanged one keeps its ratings.

How this answers "students joke": a joke does not enter (5); if it enters, many faces sink it and one student cannot lift it; every proposal gets about the same number of ratings, so the luck of the deal is gone; nobody rates their own group's proposal; the way to a better score is to read what the class misses and fix it.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Student | Read other groups' proposals and say honestly how good each is for them | Any score, count of faces or another student's rating before Results; which group wrote a proposal before Results; their own group's proposal among those to rate |
| Group whose text was returned | Understand why and fix it while there is time | The AI's answer for another group |
| Group in the improve part | See what the class misses in its proposal and fix it | Who marked what; any face or score of its proposal; marks on another group's proposal |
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
| Rating (new) | One student's face for one version of a proposal: -1, -0.5, 0, 0.5, 1 | 0..1 per student per proposal version; never for the own group's | none → saved → changed (until the part ends) → locked; put aside when the text changes |
| Missing-need mark (new) | One student's answer to "which need does this proposal miss?": one of the class's needs | 0..1 per student per proposal; only in the first rating part; only after the face | none → marked → changed → frozen when the improve part opens; put aside when the text changes |
| What the class marked (new) | For one proposal: per need, how many students marked it as missing. No names | 1 per proposal, 0..n rows | built when the improve part opens; read only by that group and, as numbers, by the teacher's group sheet |
| Consensus score (new) | The Freedi score of a proposal from its ratings | 1 per ranked proposal | absent while rating → computed on entering Results |
| Ranked proposal | A proposal with enough ratings to get a score | — | not enough ratings / ranked |
| Leading proposals (new) | The top proposals when the first is not clearly ahead | 0, or 2 and more | computed with Results |
| Results (changed) | Scores, one winning proposal or the leading proposals, the class goal, the talk question | 1 per game | as today |
| Retired for new games | Comparison, placement, per-student letters א ב ג, place, need champion, AI percent on the stage, talk need from the AI | | Old games keep them (§6.7) |

**Mapping onto the Statement tree.** Unchanged: a group proposal is the operational doc `classGroupProposals/{tableId}`, not a Statement (base spec §2, architecture 2.6). Ratings are **not** `evaluations` documents, although the classic game writes them so (`userEvaluations.ts`): an evaluation doc is readable by the class and carries the evaluator, and its trigger writes a live consensus onto a doc that phones read. Both break "no numbers while rating". Proposed for the architect: `classProposalRatings/{mainId}--{uid}`, owner-only: the sets dealt (opaque key + text + version), `ratings` (key → value) and `missing` (key → need id). The server sums and calls the shared `calcAgreement(sum, sumOfSquares, n, N)` on entering Results. Same formula, same file, no copy.

**Consensus inputs.**
- n = students who rated the final version of this proposal (ratings of an older version,  of a hidden proposal, or of one's own group's, do not count).
- N = students in the game (`statementSettings.studentCount`, the server's count of students who joined) minus the members of the group that wrote the proposal. Not the planned class size (`classSize`, default 40): it would lower every score in a class of 25.
- Turnout per proposal is partial (a third of the class at the minimum), so the formula's confidence penalty applies. Because sets are dealt least-rated first, n is almost equal for all proposals, so the penalty is almost equal too.
- Results show n and N next to every score (the formula's own integrity note).

## 3. Labels
Keys go in `apps/join-class/src/lib/locales/needs/{he,en,ar,de,es,fa,nl}.ts` (student and shared) and `locales/needsTeacher/{same 7}.ts` (teacher only), read with `t()`. The planning row is in `locales/needsEditor/{same 7}.ts`. (?) = Hebrew to check.
| Concept | EN label | HE label | i18n key | Route | Code type | Synonyms to retire |
|---|---|---|---|---|---|---|
| Step 8 | Rating | דירוג | NEW `step.rate` | — | step key and type `rate`; parts `dealing`, `rate`, `improve`, `rateAgain` | השוואה (`step.compare`, kept only for old games), הצבעה |
| Rating (the act) | Rate each proposal | דרגו כל הצעה | NEW `needs.rate.lead` (same words as `allProposals.instruction`) | — | `ratings` | לייק, ציון, הערכה |
| The question on the card | How good is this proposal for what matters to you? | עד כמה ההצעה הזאת טובה למה שחשוב לכם? (?) | NEW `needs.rate.question` | — | — | — |
| Five faces | Liked · Quite liked · Neutral · Quite disliked · Disliked | אהבתי · די אהבתי · נייטרלי · די לא אהבתי · לא אהבתי | existing `evaluation.like`, `.half_like`, `.neutral`, `.half_dislike`, `.dislike` | — | 1, 0.5, 0, -0.5, -1 | — |
| Parts of step 8 (read-only marker) | Rating › Improving › Rating again | מדרגים › משפרים › מדרגים שוב (?) | NEW `needs.part.rate`, `.improve`, `.rateAgain` | — | part keys | "סבב" |
| Missing-need mark | Which need does this proposal miss? · Misses: {{need}} · It misses nothing | איזה צורך חסר בהצעה? · חסר: {{need}} · לא חסר כלום (?) | NEW `needs.rate.missing_ask`, `.missing_picked`, `.missing_none` | — | `missing` | הערה, תגובה, ביקורת |
| What the class marked | What the class misses in your proposal · {{n}} students: {{need}} is missing · The class marked no missing need | מה חסר לכיתה בהצעה שלכם · {{n}} תלמידים: חסר {{need}} · הכיתה לא סימנה צורך חסר (?) | NEW `needs.improve.title`, `.row`, `.none` | — | `missingCounts` | ציון, משוב AI |
| Improve part, lead | You have {{time}} to improve the proposal. You may also leave it as it is | יש לכם {{time}} לשפר את ההצעה. אפשר גם להשאיר אותה כמו שהיא (?) | NEW `needs.improve.lead` | — | part `improve` | — |
| A changed text is rated anew | If you send a new text, the class rates it from the start | אם תשלחו נוסח חדש, הכיתה תדרג אותו מההתחלה (?) | NEW `needs.improve.restart` | — | — | — |
| New text sent in the improve part | Sent. The class will rate the new text · You sent nothing new, so your proposal stays as it was | נשלח. הכיתה תדרג את הנוסח החדש · לא שלחתם נוסח חדש, אז ההצעה נשארה כמו שהייתה (?) | NEW `needs.improve.sent`, `.kept` | — | — | — |
| Teacher: stage line, improve part | Every group got what the class misses in its proposal | כל קבוצה קיבלה את מה שחסר לכיתה בהצעה שלה (?) | NEW `needs.stage.improve_how` | — | — | — |
| Changed proposal on a card | This proposal was improved. Rate it again | ההצעה הזאת שופרה. דרגו אותה שוב (?) | NEW `needs.rate.changed` | — | `version` | — |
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
| Teacher: improve status | {{k}} of {{n}} groups sent a new text | {{k}} מתוך {{n}} קבוצות שלחו נוסח חדש (?) | NEW `needs.status.improved` | — | — | — |
| Teacher: bar, inside step 8 | Go on to improving · Go on to rating | מעבר לשיפור · מעבר לדירוג (?) | NEW `needs.bar.open_improve`, `.open_rate_again` | — | — | — |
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
1   Step 8 Rating: rating (faces, and which need is missing) › improving (our proposal + what the class misses) › rating again
1   Step 9 Results: the class's result › our proposal's score
```
Role: teacher (home = `/t`)
```
0 /t
1   /t/plans/:planId
2     /t/:mid                 Game screen = projector: stage + navigation bar
3       Step popup
3       /t/:mid/table/:n      One group: text, state (sent / not a proposal yet / unsent changes / hidden), ratings so far (count only), what the class marked (numbers), hide or put back
3       /t/:mid?view=texts    "מה כתבו" (teacher only): every proposal with its group and how many ratings it has
```
Depth stays 3.

## 5. Navigation model
- **Global (teacher):** the bar is unchanged; inside step 8 its big button is "מעבר לשיפור", then "מעבר לדירוג", then "פתיחת השלב הבא: תוצאות" (as "מעבר לכתיבה" works today). The circle of step 8 is "דירוג". Its popup refuses with "אין מספיק הצעות לדירוג" when fewer than 2 proposals are in play; the big button is then "מעבר ישר לתוצאות" (existing). The Results popup refuses when no rating exists (existing key `needs.refusal.no_comparison`, new text).
- **Global (student):** none, as today.
- **Local (student, step 8):** the read-only part marker מדרגים › משפרים › מדרגים שוב. In the rating parts: one growing list. Proposals not yet rated first; rated ones fold under "דירגתם {{n}}" and can be opened to change a face. The button "עוד {{n}} הצעות" appears when every proposal in hand is rated.
- **Contextual (teacher):** group card → group sheet → hide / put back. During Rating the stage shows numbers and names only; texts with group names are in "מה כתבו" (the private door, existing).
- **Back paths:** as today. §6.5 says what a back move keeps.
- **Deep links and URL shape:** no new route. `/m/:mid`, `/t/:mid`, `/t/:mid/table/:n`, `/t/:mid?view=texts`.

## 6. Task flows
### 6.1 Timer rule (replaces the rows of steps 7 and 8 in the base spec §6.1)
| Step (seconds) | When the clock ends |
|---|---|
| 7 Group proposal (round + write 360) | **The latest text counts.** If the draft differs from what was sent and it can be sent (not empty, within the word limit, passes the language check), the server takes the draft as the final version. If it cannot, the last sent version stands and the group's phone says why. Never sent and the draft cannot be taken: no proposal. Then the entry check runs once on every final text: "not a proposal yet" stays out of Rating. A check that fails or is late lets the text in and marks it for the teacher |
| 8 Rating, part 1: rating (handing out, then 150) | The improve part opens. Faces and marks given so far are saved; the marks are frozen and counted for each group. A proposal in hand with no face is "not rated": it is not a zero |
| 8 Rating, part 2: improving (120) | The latest-text rule and the entry check of step 7, again. A group that sent nothing new keeps its text and its ratings. A new text that cannot be taken, or that is "not a proposal yet": the last version that was in play stays, with its ratings |
| 8 Rating, part 3: rating again (180) | Step 9. Saved ratings count. The list becomes read-only |
| 9 Results | As today: nothing moves |

### 6.2 Rating rules (the server hands out; a phone never chooses)
- **Set size 5** (`rules.rateBatch`), or all the others when the class has fewer. MC uses 6 for shorter texts; these are up to 45 words.
- **Least-rated first.** A set is the 5 proposals this student has not rated in their current version that have the fewest ratings so far; ties by chance. Never the student's own group's (the group at that moment). A set is made when it is asked for, not in advance, so a hidden proposal or a latecomer needs no new deal.
- **Which need is missing (part 1 only).** After the face, the card asks "איזה צורך חסר בהצעה?". One tap opens the class's needs, the student's own three first; one tap picks one need, or "לא חסר כלום". It is optional and it never changes the score. No typing.
- **A changed text starts from zero.** Its old ratings and marks are put aside (they belong to the old text). In part 3 it is new to everyone, also to those who rated the old one, and it is handed out first. An unchanged text keeps its ratings and goes on being handed out to those who have not seen it.
- **The minimum is the first set**, in part 1 and again in part 3. The stage counts who finished it and names who did not. Nothing blocks a student who stops: the clock moves the class.
- **More only after the set in hand is rated.** No skipping a proposal by asking for more. "More" stays until nothing is left.
- **A face can be changed** until time ends.
- **After rating, a student sees their own face and their progress. Nothing else.** No score, no counts.
- **Enough ratings to be ranked** (`rules.minRatings`): at least a fifth of the class, and never fewer than 3 (31 students → 7). With 30 students and 15 proposals one set each gives every proposal about 10 ratings, so a text changed in the improve part can still pass the line in part 3. A proposal under the line is shown at Results as "אין מספיק דירוגים", with no score.
- **Group size (`tableSize`):** 2 → about 15 proposals; a student sees 5 to 14 of them. 3 → about 10; 5 to 9. 4 and more → 7 or fewer; the first set is all or nearly all, and "more" may never show. 2 proposals in play: each student rates the other one. Fewer than 2: no Rating.
- **Read time:** a face is accepted only after the proposal was on screen a few seconds (`rules.readSeconds`, proposed 3). Ten students finished the old step in under a minute.
- **Same face for everything** (5 or more proposals, one face): counted as it is. The stage shows how many students did so (a number, no names), for the teacher to say a word.

### 6.3 Role: student
Task: send a real proposal (step 7; 3 actions: write, check, send)
1. S7b — the pen holder writes. Any change after a send shows "יש שינויים שלא נשלחו" and makes "שליחת ההצעה שלנו" the main action again.
2. S7b — send. If the entry check says no: "עוד לא הצעה: חסר צעד ממשי. מה בדיוק עושים?" The text stays open; a new send is checked again.
3. S7b — in the last 30 seconds the screen says which text the class will get: "כשהזמן נגמר, הכיתה מקבלת את מה שכתוב כאן", or "הנוסח החדש ארוך מדי, אז הכיתה תקבל את מה ששלחתם".

Task: rate (step 8, parts 1 and 3; 5 taps for the minimum; 1 tap per extra set and 1 per proposal after it; 2 more taps for each missing need marked)
1. S8 — "מה שחשוב לי": my 3 needs, read-only, in my order. Under it the first 5 proposals.
2. S8 — tap a face on each. In part 1, optionally: "איזה צורך חסר בהצעה?" → pick one need.
3. S8 — "עוד {{n}} הצעות"; repeat.
4. S8 — "דירגתם את כל ההצעות. מחכים לתוצאות", or the clock ends.

Task: improve our proposal (step 8, part 2; 0 to 3 actions)
1. S8i — read "מה חסר לכיתה בהצעה שלכם": rows like "8 תלמידים: חסר 'שיהיה מקום שקט ללמוד'", most marked first. No faces, no score.
2. S8i — take the pen, rewrite, optionally check, send. Or leave the text as it is.
3. S8i — the same state lines as S7b: unsent changes, which text the class gets, not a proposal yet.

Task: read the result (step 9; 0 taps)
1. S9 — the class's result, then "ההצעה של {{group}}": its agreement score, how many rated, how the five faces split.

### 6.4 Role: teacher
Task: run Rating (0 presses)
1. Stage — the status line, the list "מחכים לדירוג של:" (names of students who did not finish their first set, as in the pick step), and the same-face count.
2. Stage — the clock ends; Results open.

Task: run the improve part (0 presses): the stage says what the groups are doing and shows "{{k}} מתוך {{n}} קבוצות שלחו נוסח חדש". "+ דקה" works as in every step.

Task: see how many ratings each proposal has (1 press): "עוד" → "מה כתבו" → each proposal with its group and "{{n}} דירוגים".

Task: take out a bad text (3 presses)
1. Stage or "מה כתבו" — open the group.
2. Group sheet — "הסתרת ההצעה מהכיתה". From that moment it is handed to nobody, leaves every phone's list, and its ratings do not count. "החזרת ההצעה לכיתה" undoes all three: its ratings count again and, being the least rated, it is handed out first.

Task: let in a text the AI returned (3 presses): group sheet → the state "עוד לא הצעה" → "החזרת ההצעה לכיתה". The teacher's word beats the AI's, both ways.

### 6.5 Going back after students acted (replaces rows 7 and 8 of the base spec)
| Back to | Kept | Open again | Restarts or becomes invalid |
|---|---|---|---|
| 7 Group proposal | Texts, versions, all ratings and marks | Pen, check, send | Only a proposal whose text changes loses its ratings and marks; on re-entry it is new to everyone and is handed out first. Other proposals keep theirs |
| 8 Rating (a back move or a circle enters at part 1) | Ratings, marks, sets in hand, texts | Faces, marks, "more"; then the improve part again with full time, with the marks counted anew | Results leave the phones and are computed again on re-entry to 9. In the second pass, too, only a text that changes loses its ratings |

### 6.6 Other cases
- **Latecomer at step 8:** side, my 3 needs, seated (base spec). In a rating part: a first set that leaves out the new group. In the improve part: joins the group's text as a reader and may take the pen. Counts in N from the moment of joining.
- **A group that changes nothing:** nothing happens to it. Its ratings stay and grow in part 3.
- **A group with no marks:** the panel says "הכיתה לא סימנה צורך חסר"; the group may still improve. A proposal that fewer than 3 students rated in part 1 shows the same line, so one student's mark is never shown alone as "the class".
- **A hidden or returned proposal in the improve part:** its group sees no panel (marks on a text the class does not see are not shown), the line "ההצעה שלכם לא נכנסה לדירוג" and its text, open. A returned text that is fixed and passes the entry check enters part 3 as a new text. A text the teacher hid stays out until she puts it back.
- **A group of one, or with no phone:** as in step 7; the text stays as it is.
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
The real game took 34 minutes; a lesson is 35 to 40. Step 8 is now 150 + 120 + 180 = 450 seconds, 150 more than Compare's 300. What pays for it: writing in step 7 goes from 480 to 360 (the group gets its 2 minutes back in the improve part, when it knows more), and the clock of step 9 goes from 300 to 270 (it moves nothing). The plan's total does not change. The entry check adds no screen time: it runs with the send.

## 7. Screen inventory
The title rule and the loading rule of the base spec hold for every row.
| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| S7b Our proposal (changed) | `/m/:mid` | Write, check and send one text | As today | As today | Need check failed (as today); entry check failed: sent as it is; **not a proposal yet**: the line, text stays open; send failed: queued | Not the pen holder: reads the live text and the same state lines | "נשלח. אפשר עוד לשפר"; on any change after it "יש שינויים שלא נשלחו"; last 30 s: which text the class gets; after time: read-only, showing the text that counted |
| S8 Rating (replaces Compare; step 8, parts 1 and 3) | `/m/:mid` | Rate the proposals in hand (part 1: also mark a missing need), ask for more | Fewer than 2 proposals in play: "אין מספיק הצעות לדירוג" | "מחלקים הצעות" while the first set comes; a later set: the list stays, the button waits | A face not saved: stays lit, "הדירוג לא נשמר. מנסים שוב"; a set that does not come: retries by itself, the rated list stays usable; a proposal hidden meanwhile: leaves the list | Time over: read-only with own faces, "הזמן נגמר. מחכים לתוצאות". Own text returned: the one line above the list | Part 3: a changed proposal carries "ההצעה הזאת שופרה. דרגו אותה שוב". First set in hand: progress "דירגתם {{n}} מתוך {{m}}". First set done: "עוד {{n}} הצעות" and "אפשר לשנות פרצוף עד שהזמן נגמר". All rated: "דירגתם את כל ההצעות. מחכים לתוצאות" |
| S8i Improving (new; step 8, part 2) | `/m/:mid` | Fix our proposal with what the class misses | No marks, or fewer than 3 raters: "הכיתה לא סימנה צורך חסר". Group with no proposal: an empty text to write, no panel | Panel pending: the text is usable at once, the panel says "טוענים" | As S7b: check failed, not a proposal yet, send failed (queued), too long | Not the pen holder: reads the live text and the panel. Hidden or returned text: no panel, the one line, text open | "נשלח. הכיתה תדרג את הנוסח החדש"; nothing sent: the old text stays, says so when time ends |
| S9 Results (changed) | `/m/:mid` | See what the class agreed on and how our proposal did | No group (late at 9): the class's result only. Group with no proposal in play: the class's result and one line why | "מחשבים תוצאות" | Results missing: retries by itself | — | One of: the winning proposal · the leading proposals · no agreement yet. Then our proposal: score, "{{n}} מתוך {{N}} דירגו", face split, or "אין מספיק דירוגים". Old game: the old screen |
| T7 Stage, step 7 (changed) | `/t/:mid` | Show how many groups are ready | 0 sent | Numbers "…" | — | — | "{{k}} מתוך {{n}} קבוצות שלחו", "{{k}} קבוצות: עוד לא הצעה", "{{k}} קבוצות עם שינויים שלא נשלחו" (numbers; her cue for "+ דקה"), the class goal line. The AI percent and "ההצעה הטובה בכיתה" are gone |
| T8 Stage, step 8 (replaces Compare) | `/t/:mid` | Show that the class is rating and who is not | Fewer than 2 in play: the reason and "מעבר ישר לתוצאות" | "מחלקים הצעות" | Counts not read: "…", the clock still runs | — | The two stage lines, the status line, "מחכים לדירוג של:" with names, "כולם דירגו" when none, the same-face count. Never a text, a score or a face count |
| T8i Stage, improve part (new) | `/t/:mid` | Show that the groups are improving | No proposal in play: goes on to part 3 by the clock | Numbers "…" | — | — | "כל קבוצה קיבלה את מה שחסר לכיתה בהצעה שלה" (?) (`needs.stage.improve_how`), "{{k}} מתוך {{n}} קבוצות שלחו נוסח חדש", the counts of "not a proposal yet" and unsent changes. Never the marks of a group |
| T9 Stage, step 9 (changed) | `/t/:mid` | Give the class its result and start the talk | No ranked proposal: "אין מספיק דירוגים" and the talk question | "מחשבים תוצאות" | Results missing: retries | — | Winning proposal, or leading proposals as equals, or no agreement; each with group name, text, score, n of N, face split; the class goal reached or not; the talk question; the other proposals below by score; unranked last. Old game: the old stage |
| T-group One group (changed) | `/t/:mid/table/:n` | Fix one group; hide or put back its text | No text yet | Names pending | Hide failed: says so, nothing changes | — | State: sent / not a proposal yet / unsent changes / hidden; during step 8 "{{n}} דירוגים" and what the class marked as missing (numbers per need); no score, no faces |
| T-texts What they wrote (changed) | `/t/:mid?view=texts` | Teacher-only reading of all proposals | "עוד לא כתבו" | List pending | — | The warning that a projected screen shows this page (existing) | Each proposal: group, text, state, "{{n}} דירוגים". From Results: the score too |
| T-peek Step popup | over `/t/:mid` | As today | — | — | The refusals of §5 | — | — |

## 8. Findability
- **Proposals on a phone (up to 14 cards of 45 words).** One list, no search. First: not yet rated, in the order handed out. Then: rated, folded under "דירגתם {{n}}", newest first. "מה שחשוב לי" stays reachable at the top for the whole step.
- **Stage at Results (up to 15 proposals).** Winning or leading first; then the rest by score; then "אין מספיק דירוגים". Hidden ones are not listed.
- **Missing-need picker (10 to 12 needs).** One list: my three first, in my order, then the rest by the need's number (the base spec's order), then "לא חסר כלום".
- **What the class marked (up to 12 rows).** Most marked first; a need nobody marked is not listed.
- **"מה כתבו".** Proposals by table number; during Rating also a sort by fewest ratings, so a proposal that lags is on top.
- **"מחכים לדירוג של:".** Names in the roster's order; only those who did not finish the first set, so the list shortens by itself.

## 9. Open questions and assumptions
For Tal, most blocking first:
- **Q1 Too close to call: the threshold.** A fixed gap (proposed 0.1 on the -1 to 1 scale)? Or the rule "the first's score must be above the second's plain average"?
- **Q2 What a student can tell a group.** Proposed and written in this spec: one tap, "which need does this proposal miss?", no typing. Confirm? And: also allow one short written suggestion (through the game's language check, shown without names, at most 3 per group)? **Recommended: not in the first build.** Free text is where jokes come back, and 2 minutes are too short to read it.
- **Q3 A divided class.** The shared score subtracts only the doubt from who did not rate. A proposal that half love and half hate can score like one that everybody finds "ok". With sets the doubt is real but about equal for all proposals, so it does not separate them. The formula is shared by all apps and is not changed here. Until Tal decides, Results always show the face split, so a divided proposal is visible.
- **Q4 Class goal:** which score means "the class agrees" (proposed 0.3)?
- **Q5 Need champions and the "hardest need" question are retired.** OK?
- **Q6 The score on the big screen:** the word "ציון הסכמה"? Shown from -1 to 1, or from -100 to 100?

Assumptions: A1 set size exactly 5. A2 N = students who joined, minus the proposal's group. A3 enough ratings = a fifth of the class, at least 3. A4 a read time of about 3 seconds before a face counts. A5 same-face students are counted; the stage shows only how many. A6 the latest text counts at time-end when it can be sent; a text is never cut. A7 a failed entry check lets the text in. A8 the teacher's put-back beats the AI. A9 no number or letter on a proposal while rating. A10 the AI's need coverage stays on the group's phone as "עונה על n מתוך total צרכים", without a percent. A11 marks are taken only in part 1 and only after a face. A12 a panel needs at least 3 raters of that proposal. A13 step 8 is one circle with three parts, not three steps. A14 the planning screen's "יעד הכיתה" field (a percent today) changes meaning with Q4; that row of `join-class-game-planning.md` must be updated.

Not checked: whether `studentCount` counts twice a phone that came back with a new identity (it would lower every score a little); how the entry check behaves on real texts (test on invented sentences first, then on the first classes, as in Phase 0).

## 10. Handoff to UX
Fixed by this spec, build against it as written:
- **Steps and order:** §4. Step 8 has key and type `rate`, parts `dealing` (untimed), `rate` (150 s), `improve` (120 s), `rateAgain` (180 s). One circle, "דירוג". Step 7's writing part is 360 s; step 9's clock 270 s.
- **Improve part:** what the group sees (per need, how many students; never names, faces or scores), who sees it (that group; the teacher's group sheet as numbers; never the stage), the 3-rater floor, a changed text starts from zero and is handed out first, the cases of §6.6.
- **Rating rules:** every line of §6.2: sets of 5, first set = the minimum, least-rated first, never the own group's, more only after the set in hand is rated, faces changeable until time ends, nothing about others' ratings before Results, no shared handle on a card.
- **Timer-end rules:** §6.1, with the latest-text rule.
- **Proposal states and where each shows:** sent, not a proposal yet, unsent changes, hidden (S7b, T7, T-group, T-texts).
- **Screens and states:** every cell of §7. The stage at step 8 never shows a text, a score or a face count.
- **Results:** §6.7: no places; winning, leading or no agreement; always n of N and the face split; old games open the old screens by `basis`.
- **Back moves:** §6.5.
- **Labels and keys:** every row of §3, in all 7 language files of the folder named there. Only Hebrew marked (?) may change, after a native read; the key stays.
- **Numbers that are settings, not constants:** `rateBatch` 5, `minRatings`, `readSeconds`, `goalScore`, and the too-close threshold (Q1).

Yours to decide: how five 45-word cards and five faces fit a phone; how "מה שחשוב לי" stays in view without taking the screen; how a rated card folds and reopens; how the missing-need question sits under the faces without slowing the main tap; how the panel of marks and the text share a phone in the improve part; how the read time is felt without looking broken; how the last-30-seconds line about which text the class gets is made impossible to miss; how the score is drawn for 13-year-olds (number, bar, faces) and how a negative score looks; how the face split is drawn; how leading proposals look as equals (not by colour alone); how "not a proposal yet" reads as help and not as a fail; the RTL order of the five faces (keep the rule Class already has).
For the ethics pass (`ethical-ux-psychologist`): showing every group its score in front of the class; the list of names of who has not rated yet; the same-face count; how "8 students: missing…" feels to a group of two.
