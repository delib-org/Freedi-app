# Class: needs game after the third class — IA spec

Status: agreed (amended 2026-12-30: turns are taken by a press; the check never ends by itself)
Date: 2026-12-30
Adds to: `join-class-needs-game.md`, `join-class-needs-consensus.md`. Their labels and rules hold unless changed here.
Paths: `F/` = `functions/src/classroom/`, `N/` = `F/needs/`, `S/` = `packages/shared-types/src/models/classroom/needs/`, `A/` = `apps/join-class/src/`.

## 0. Why, and what was decided

A class of 27 students, 40 minutes, mostly pairs: 19 wrote a need, 2 joke proposals reached the class, 10 never finished comparing, the closing talk got 73 seconds, and one student came back as a new person in another group.

| | Decision | Why this one |
|---|---|---|
| A | Names on the waiting stage. Student and teacher can both fix a name. | The teacher sees who is in before she starts |
| B | Same browser: one tap (exists). Other browser: type the name, teacher approves, everything moves. | Reuses the seat claim. Never a silent takeover |
| C | A student takes the turn by pressing "אני רוצה לדבר", has the speaking time, and the button becomes "סיימתי". One stored fact per group, `ClassTable.pace`. | Tal, 2026-12-30: "return the old version". No server timers |
| D | Proposals wait in a new part before the rating, until the teacher presses. One private page; the projected bar shows numbers only. | Works with one projected computer; better with a phone |
| E | One "מידע" control opens a layer over the work screen, which stays mounted. | Nothing typed can be lost; no route, no server |
| F | A 30 second part, "צורך או פתרון?", before the needs round. | Does not depend on the teacher explaining it |
| G | A phone writes only when it leaves and when it returns. "Did nothing" is derived. | About two writes per absence |

**Old and new games.** The server builds the plan when a game starts, so every game started after release gets the new parts, also from a saved plan. A game already running has no `rules.ownPace`, no `rules.teacherCheck` and none of the new parts, and must behave exactly as today. Every new field is optional and a plain string, number or boolean.

## 1. Audiences

| Audience | Goal | Must never see |
|---|---|---|
| Student | Take part, at the group's pace, and come back after losing the page | Other groups' members, who is marked, an unapproved proposal of another group |
| Teacher (not technical) | Know who is in, let proposals through, notice who needs her | - |
| Class in front of the stage | Know what to do now | Unapproved texts, marks, who wrote what |

## 2. Object model

Mapping to the Statement tree is unchanged: the lesson is the Statement; all below are game documents keyed by `mainId`.

### 2.1 Fields

| Object (doc) | Field | Written by | Read by | Rules change |
|---|---|---|---|---|
| Game `classNeedsGames/{mainId}` | `plan.rules.ownPace?`, `plan.rules.teacherCheck?: boolean` | `buildPlan` | all | no |
| Game | `stepEnteredAt?: number` new on every entry to a step, kept across its parts | `movedTo` | all | no |
| Game | `stoppedMs?: number` total time the clock stood | `runClock`, and a move from a stopped clock | all | no |
| Group `classTables` | `pace?: { visit, partIndex, spokenUids, speakerUid?, fromMs }` | server | its members, teacher | no |
| Group | `writerVisit?: number` the `stepEnteredAt` the pen belongs to | server | same | no |
| Proposal `classGroupProposals` | `approved?: { hash, at, by }`, by = `teacher` (one by one, or with the bar's press) | server | its group, teacher | yes, see 2.4 |
| Proposal | `entry.state` gets the value `look` (a joke, or names a person) | entry check | same | no |
| Claim `classSeatClaims` | exists; `seatId: ''` in a needs game | server | requester, admins | no |
| Away mark `classAwayMarks/{mainId}--{uid}` (new) | `mainId, uid, awayAt?: number, updatedAt` | the student's phone, own doc | admins only | yes, new |

The game doc is readable by any signed-in user, so it still holds no uid and no name. The away mark is not on the subscription, because group members read each other's subscriptions. Add `classAwayMarks` to `NEEDS_GAME_COLLECTIONS`, so permanent delete covers it.

### 2.2 New plan parts

| Step | Parts | Length |
|---|---|---|
| `needs` | **explain**, round, write | explain 30 s; the teacher may end it early |
| `rate` | **gather**, **teacherRead**, dealing, rate, improve, **gather**, **teacherRead**, rateAgain | gather untimed work; teacherRead untimed (`seconds: 0`), `until: teacher` |

- `gather` takes over from `dealing`: count points, take drafts, enter finals. `dealing` only deals.
- `teacherRead` ends only by her press (Tal: nothing reaches the class until she lets it). The sweep never moves it.
- Going back to `needs` when class needs exist lands on `round`, not `explain`.
- To pay for the time, defaults change: tables 120 to 90, group writing 360 to 330, second rating 180 to 150. The check is untimed and is not counted in the plan's length. A saved plan keeps its own lengths, so it grows by 30 s and the check.

### 2.3 Own pace: the rules

**Game time** `g = effectiveNow - stoppedMs`. It runs on across parts and freezes while the clock is stopped, so stop and run need no other rule.

**Nobody is given a turn.** While the floor is free, every member who has not spoken sees "אני רוצה לדבר". The first press takes it: their speaking time starts, their button becomes "סיימתי", and the others see who speaks and how long is left. "סיימתי" or the end of the time frees the floor. A member may also give up their turn ("אני מוותר/ת הפעם"), which counts as having spoken. No order, no time to prepare between turns.

`groupPaceOf(game, table, now)` is pure, in `S/pace.ts`, and used by server and phone. It returns `{ partIndex, floor: 'free' | 'taken' | 'open', speakerUid, turnEndsMs, spokenUids }`:
1. Stored `pace` counts only if `pace.visit === game.stepEnteredAt`. Otherwise the group is in the class's part, nobody has spoken and the floor is free.
2. A speaker's time ends at `fromMs + slot`, with no write: from then on they count as having spoken and the floor is free. The slot is `slotMsOf` as today, so a group of three in a class of pairs has shorter turns.
3. When all members have spoken, the group is in the next part of the **same step**.
4. The result is the later of this and the class's part. The class never leaves a group behind; a group never leaves the step.

| Case | Rule |
|---|---|
| Two press "אני רוצה לדבר" at once | First transaction wins; the other gets `floor-taken` and sees who speaks |
| "סיימתי" twice, or after the time ended | `ok`, nothing written |
| Nobody presses | The class's clock still ends the round. After 15 s with a free floor the phones say "מי רוצה להתחיל?" |
| A member is away and never presses | The others wait for the class's clock, as today |
| Plus one minute | Moves only the class's end. The running turn keeps its length; the group gets more writing |
| Teacher moves the class | Everyone moves |
| Step back or re-entry | New `stepEnteredAt`, so old pace is void |
| Group of 1 | No round: straight to writing. In question rounds: one turn, with the buttons |
| Late student | Has not spoken, so may take the floor while the round lasts. Never pulls a group back from writing |
| Student moved or removed | Same transaction takes them out of `spokenUids`; if they were speaking, the floor is free |
| Question rounds | Choosing a question starts the group's round at once. After the last round, open talk |
| Pen | Pen time is counted in game time from `writerVisit`, so it does not jump when the class's part changes |
| Old game without `ownPace` | Turns by the clock (`speaking.ts`), untouched |

The class waits together only at `needsPick` and at `rate`.

### 2.4 The teacher's check

In a game with `teacherCheck`, a proposal is **in play** when it is sent, not hidden, not returned, and `approved.hash === sent.hash`. A new text without approval is treated in `N/rating/pool.ts` as a returned one is today: the text already in play stays.

`teacherRead` ends only when she presses. The bar's press approves every undecided text with entry `ok` and opens the rating; texts marked `look`, `unchecked` or `returned` stay out until she decides. Moving to the rating with the step menu is the same press. Fewer than two in play: the existing `needs.refusal.too_few_to_rate` state, with "מעבר ישר לתוצאות". She may also approve texts and go back to the step. After 60 s the bar's button draws attention, on her screens only.

**The stop after improving** (Tal, 2026-12-30: "after feedback, there should be a stop, so things will not change during evaluation"). `gather` and `teacherRead` come once more between `improve` and `rateAgain`. She may approve new texts already while the groups improve; the rest wait for her at the stop, where a group she sends back may write again. Her press opens the second rating. From then on no text changes: approve and send back are refused with `too-late`, the buttons are gone, and a group whose new text was not let in is rated by its earlier one. Hiding a proposal still works.

Nothing but her approval lets a text in. These override anything above or elsewhere that says otherwise:

- **Putting back only un-hides.** It never approves; what plays is the approved text of the group. A returned proposal is not offered as "show".
- **A text she sent back stays out** when it comes again (`returnedKeys`: compared without spaces, punctuation and case; the last 10). The bar's press leaves it; only her approval of that item lets it in.
- **Her decision beats a late AI answer**: no entry is written over an approval.
- **What the class sees is the rated text.** The results carry it (`consensus.proposals[].body`); no screen reads a group's current text there.

Firestore rules: `groupsWrite` must also allow the part `teacherRead`, so a returned group can fix its draft. The server accepts a send there only from a returned group.

### 2.5 Coming back: what moves

One transaction in `classResolveSeatClaim`, needs-game branch. Where both identities have a document, the **old** one wins.

| Moves | Where |
|---|---|
| Name, group, joined step | subscription; name claim |
| Same place in the speaking order, seat time, pen | `classTables` |
| Side | `classSides` |
| Need, picks, ratings, comparisons | `classRawNeeds`, `classNeedChoices`, `classProposalRatings`, `classComparisons` (copy to new uid, delete old) |
| Rights on the proposal and own questions | `draftBy`, `sentBy`, `classOwnQuestions.uid` |

If the newcomer was already seated elsewhere, they leave that group. The old identity loses `tableId`, gets `seatMovedAt`, and its phone shows the existing "הדיון ממשיך במכשיר אחר".
**Cannot move:** the anonymous account itself, text typed and never sent on the old phone, language flags.

### 2.6 Actions and refusals

| Callable | Action | Who | Refusals |
|---|---|---|---|
| `classSaveName` | `{ change: true }` lets a named student rename | student | `name-taken`, `not-live` |
| `classNeedsTeacher` | `renameStudent { uid, name }` | teacher | `name-taken`, `empty` |
| `classNeedsStudent` | `askReturn { name }` files a claim | student not yet seated | `no-groups-yet` (then an ordinary join) |
| `classResolveSeatClaim` | adds `heldUid?`: whose place it is | teacher | `not-now` while a mix or deal runs (client retries), `no-match` |
| `classNeedsTeacher` | `joinIdentities { fromUid, heldUid }`: the same transaction, started by her | teacher | same |
| `classNeedsStudent` | `takeFloor { tableId, partIndex }`, `endTurn { tableId, partIndex }`, `skipTurn { tableId, partIndex }` | a member of the group who has not spoken; the speaker; a member who has not spoken | `floor-taken`, `not-now`, `not-live` |
| `classNeedsTeacher` | `approveProposals { items: [{ tableId, hash }] }` or `{ passed: true }` | teacher | `text-changed` per item, `too-late` |
| `classNeedsTeacher` | `returnProposal { tableId, hash }` | teacher | `text-changed`, `too-late` |

`hideProposal` stays; putting a text back also approves it.
**No empty names:** seating skips students with no name or with `seatMovedAt`; `lateJoin` refuses `no-name`; every count (joined, ready, N) counts only named, active students. Today `rosterStudents` shows a nameless student as four characters of the uid and keeps retired ones; both must stop.

### 2.7 The podium opens place by place (asked 2026-12-30)

- The results are counted when the class gets to step 9, and nobody sees them: `game.podium = { from: 4, at }`: the places from `from` down are open.
- The bar's big button is "לגלות את מקום 3", then 2, then 1. One press opens one place, on every screen; the same press twice opens one (`revealPlace { place }`).
- A press starts 2.4 seconds of drums ("תופים… מי במקום 3?"). Then the place rises with the group's name, members, solution and score, and the board asks the group to tell the class about it. The teacher decides when to go on; no clock does.
- With the first place come the fanfare, the confetti and the rest of the results (the goal, the question to talk about, the other proposals). Only then does the button say "סיום המשחק".
- A phone says "מביטים על הלוח" and names only the places the board already opened. A group on the podium reads its place and that it is its turn to talk.
- Equal proposals share a place and open together. Where the class agrees on nothing there is no podium, and the results show at once.
- Going back a step closes the podium; hiding a proposal at the results does not, and never opens a place. An ended lesson shows everything.
- The game doc already holds the results while the places are closed, so a student who reads the network can find them. Accepted: it is a surprise, not a secret.
- The sound is made in the browser of the screen on which the results are open; without permission for sound, or where the teacher switched the whistle off, it is silent. A press closes the large QR code. Reduced motion: no shaking, no confetti.

### 2.8 One screen, and the AI at the door (asked 2026-12-30, after the watched run)

These replace what 2.4, D, G and section 5 say of a private page for reading proposals and of marks that only the teacher sees. All of it is for games with `plan.rules.teacherCheck`; older games are unchanged.

- **The teacher has one screen: the class's board.** She reads, approves, sends back and hides proposals there. No group's name is on them, since the class rates without names. What the AI is not sure of, and what was sent back or hidden, is covered until she presses "להציג". The private page stays in "עוד" for what the students wrote.
- **Who left the game is named on the board** after 20 seconds away, and the name goes when the student is back (`AwayStrip`). Students are told of this rule on the waiting screen, and a student who was named is told so on return. Nothing is counted or kept.
- **The AI checks a text before anybody sees it** (`needs/gate.ts`): bad language and jokes are blocked in needs, proposals and comments. The student sees the words in red, underlined, in their own text; nobody else sees it. When the AI does not answer, needs and proposals go on as before; a comment is not sent, since nobody else checks it.
- **A need is checked to be a need.** A solution or an unclear text comes back with an explanation and, when there is one, a need to take (`not-a-need`). After two times (`NEED_ADVICE_MAX`) the student's own words go in.
- **A comment** (up to 120 characters) can be added to a proposal after its face, in the first rating only. The group reads the comments without names while it improves.
- **The group's score** and how many rated it are shown to the group when it improves: the same calculation as the podium. With too few raters it says so and gives no number.

| Concept | HE | EN | i18n key |
|---|---|---|---|
| Who left, on the board | לא במשחק עכשיו: | Not in the game now: | `needs.away.board` |
| Covered text | הטקסט מוסתר: כדאי שהמורה תחליט אם להציג אותו | This text is covered: the teacher decides whether to show it | `needs.check.covered` |
| Blocked words | זה לא נשלח: יש כאן מילים פוגעות | Not sent: some of these words hurt | `needs.blocked.language` |
| A solution | זה פתרון, עוד לא צורך | This is a solution, not a need yet | `needs.advice.solution_title` |
| Comment | מה ישפר את ההצעה הזאת? | What would make this proposal better? | `needs.comment.ask` |
| Score | הציון של ההצעה שלכם | Your proposal's score | `needs.improve.score_title` |

## 3. Labels

Keys follow the existing files, in all seven languages (he en ar de es fa nl) under `A/lib/locales/`.

| Concept | HE | EN | i18n key |
|---|---|---|---|
| Still typing a name | עוד כותבים שם: {{n}} | Still writing a name: {{n}} | `needs.waiting.nameless` |
| Fix a name (both roles) | תיקון השם | Fix the name | `needs.name.fix` |
| Ask for a new name | בקשת שם חדש | exists | `console.rename` |
| Late arrival question | כבר הייתם במשחק הזה? | Were you already in this game? | `needs.return.ask` |
| Yes | כן, אני רוצה לחזור | Yes, I want to come back | `needs.return.yes` |
| No | לא, עכשיו נכנסתי | No, I just came in | `needs.return.no` |
| Request, on her side | {{name}} רוצה להמשיך ממכשיר חדש | exists | `console.seat_claims.line` |
| Request, no matching name | מי זה? בחרו מהרשימה | Who is it? Choose from the list | `needs.return.who` |
| She joins two identities | זה אותו תלמיד כמו… | Same student as… | `needs.return.same_as` |
| Take the floor | אני רוצה לדבר | I want to speak | `needs.round.take` (same words as `proposals.talk.claim`) |
| End my turn | סיימתי | I have finished | `turn.finish` (exists) |
| Give up my turn | אני מוותר/ת הפעם | I'll skip this time | `needs.round.skip` |
| Free floor, nobody presses | מי רוצה להתחיל? | Who wants to start? | `needs.round.who_starts` |
| Early group, no part left | סיימתם. אפשר להמשיך לדבר עד שהכיתה תמשיך | You're done. Keep talking until the class moves on | `needs.round.early` |
| Groups already writing | {{k}} מתוך {{n}} קבוצות כבר כותבות | {{k}} of {{n}} groups are writing | `needs.status.groups_writing` |
| Part name: teacher reads | המורה קוראת (?) | Teacher's check | `needs.part.teacherRead` |
| Class waits | ההצעות אצל המורה. עוד רגע מתחילים לדרג | The teacher has the proposals. Rating starts soon | `needs.check.wait` |
| While waiting | בינתיים: על איזה צורך ההצעה שלכם עוד לא עונה? | Meanwhile: which need does yours not answer yet? | `needs.check.meanwhile` |
| Status, numbers only | {{n}} הצעות · {{k}} כדאי לבדוק | {{n}} proposals · {{k}} worth a look | `needs.status.to_read` |
| Bar primary | אישור מה שעבר את הבדיקה, ולדירוג | Approve what passed, start rating | `needs.bar.approve_and_rate` |
| Bar, improved texts | אישור {{n}} נוסחים חדשים | Approve {{n}} new versions | `needs.bar.approve_new` |
| Approve one / all | אישור / אישור הכול | Approve / Approve all | `needs.check.approve`, `needs.check.approve_all` |
| Send back | החזרה לקבוצה | Send back to the group | `needs.check.return` |
| Group: sent back | ההצעה חזרה אליכם מהמורה. תקנו ושלחו שוב | Your proposal came back. Fix it and send again | `needs.check.returned` |
| Group: new text waits | הנוסח החדש אצל המורה. לדירוג נכנס רק נוסח מאושר | The teacher has your new version. The class rates the earlier one meanwhile | `needs.check.new_waits` |
| Group: its new text was not let in | הכיתה מדרגת את הנוסח הקודם שלכם | The class rates your earlier version | `needs.check.old_stays` |
| Teacher: bar, end of improving | סיום השיפור | End improving | `needs.bar.end_improve` |
| Too late | הדירוג כבר התחיל. נשאר הנוסח הקודם | Rating has started. The earlier version stays | `needs.refusal.too_late` |
| The private page | למורה בלבד | Teacher only | `needs.texts.private` |
| Its section of texts | מה כתבו | What they wrote | `console.texts` |
| Open it on a phone | פתיחה בטלפון שלי | Open on my phone | `needs.private.on_phone` |
| Section | כדאי לגשת אליהם | Worth going over to | `needs.private.approach` |
| Phone left the game | הטלפון לא על המשחק | Phone is not on the game | `needs.mark.away` |
| Nothing done yet | עוד לא התחילו בחלק הזה | Not started this part | `needs.mark.idle` |
| Info control | מידע | Info | `needs.info.open` |
| Back from it | חזרה לעבודה | Back to work | `needs.info.back` |
| Explanation title and part | צורך או פתרון? | Need or solution? | `needs.explain.title`, `needs.part.explain` |

"למורה בלבד" becomes the page's name; "מה כתבו" retires as a page name and stays as a section.

**Explanation text** (`needs.explain.body`, `.example`), the same on stage and phone, about 40 words:
> צורך הוא מה שחשוב לכם שיהיה. פתרון הוא דרך אחת להשיג אותו.
> דוגמה: מתכננים טיול כיתתי. "שניסע לים" זה פתרון. "שכולם יוכלו להשתתף" זה צורך, ויש כמה דרכים לענות עליו.
> כתבתם פתרון? שאלו: למה זה חשוב לי?

EN: "A need is what matters to you. A solution is one way to get it. Example: planning a class trip. 'Let's go to the beach' is a solution. 'That everyone can take part' is a need, and there are several ways to answer it. Wrote a solution? Ask: why does it matter to me?"
The needs question is **not** changed here. First-person or character wording will plug in at `needs.round.talk_prompt` and `needs.write.prompt`.

## 4. Hierarchy

Role: student
0 The game (one screen that follows the class, or the group inside a step)
1   Info (layer): the question, story and videos, class needs once they exist
1   My name (from my badge)
0 Entry: name, then (late only) "כבר הייתם במשחק הזה?", then waiting for approval

Role: teacher
0 Game screen `/t/:mid` (projected): stage and bar
1   Student name sheet (from a name on the waiting stage)
1   Group sheet (exists)
1   למורה בלבד `/t/:mid?view=texts` (exists, extended)
2     Waiting for you: returns, proposals to read
2     Worth going over to
2     Students: group, fix the name, same student as
2     What they wrote (exists)

## 5. Navigation model

- Global: none new. No new route.
- Local, teacher: "עוד" opens the private page as today. The status line about proposals also leads to it.
- Local, student: "מידע" is in the frame of every step after the waiting step.
- Back paths: the info layer closes with "חזרה לעבודה" or the phone's Back, and by itself when the class changes **step** (not part). The private page returns with "חזרה למשחק".
- Deep link: the private page opens on her phone from a QR shown on that page and in "עוד", after sign-in as an admin of the lesson. A student who scans it gets the existing no-permission screen.

**Where the private check happens: options compared**

| Option | One projected computer | Teacher with a phone |
|---|---|---|
| Her phone only | Fails | Works |
| Cover the stage, read on the same screen | Fails: a mirrored screen shows it | Not needed |
| **Chosen:** private page anywhere, plus numbers and one press on the bar | Works: approve what passed without showing a text, or blank the projector and read | Reads on the phone while the stage stays up |

## 6. Task flows

Student: return from another browser (3 steps)
1. Entry: type the name. Name is taken: "זה אתם, ממכשיר אחר?" Not taken but groups exist: "כבר הייתם במשחק הזה?"
2. Tap yes; wait on the existing waiting line.
3. Approved: lands in the group, at the group's present place.

Teacher: approve a return (1 step, 2 without a match)
1. On the bar: "{{name}} רוצה להמשיך ממכשיר חדש", tap לאשר. No match: the row opens the private page, and she picks who it is from names in the game.

Student: speak (2 steps)
1. Round screen, tap "אני רוצה לדבר". The time starts; all phones of the group show who speaks.
2. The same button now says "סיימתי". When all have spoken, the group is at writing.

Teacher: check proposals, projector only (1 step)
1. Bar: "11 הצעות · 2 כדאי לבדוק", tap "אישור מה שעבר את הבדיקה, ולדירוג". The two stay out.

Teacher: check proposals, with a phone (2 steps)
1. Private page: read; flagged ones first; send back or hide the bad ones.
2. "אישור הכול" approves the texts shown, then she opens the rating.

Student: read the story again while writing (2 steps)
1. "מידע". 2. "חזרה לעבודה": same text, same cursor place, pen still held.

## 7. Screen inventory

| Screen | Single job | Empty | Loading / waiting | Error / offline | Late | Done |
|---|---|---|---|---|---|---|
| Waiting stage | Who is in | Join code only | Count until the roster is read | Last names stay | Name is added | Game starts |
| My name | Fix my name | - | שומרים… | Name taken; not saved, text kept | Same | Back to where I was |
| Return question | Old or new student | - | Waiting line; "לא, אני מישהו אחר" stays available | Retry; the claim is kept | This is the late path | In my group |
| Return request (bar, page) | Approve one student | Hidden | - | "זה לא עבר. נסו שוב." | - | Row goes |
| Explanation | Need versus solution | - | - | Text is in the app, works offline | Skipped if the class is past it; the hint on the writing screen remains | Round opens |
| Round | Take the floor, speak, listen | Group of 1: straight on | Button shows it was pressed | Not sent: said beside the button, press again | May take the floor | Next part |
| Early writing | Write before the class | As the writing screen | Clock shows the rest of the round plus writing | Draft kept as today | - | Class waits for all at the next step |
| `gather` (stage, phones) | Collect proposals | - | Same words as `teacherRead` | Existing `needs.bar.failed` | - | `teacherRead` opens |
| `teacherRead`, phone | Wait with something to think about | No proposal: the meanwhile line is left out | Own proposal and the class needs | Last state stays | Joins the group, sees the same | Rating opens |
| `teacherRead`, returned group | Fix and send again | - | Pen and draft as in writing | As in writing | - | Back to waiting |
| `teacherRead`, stage | Tell the class to wait | No proposals: straight to results | Numbers only | - | - | - |
| Private page | All that only she may see | Each section hidden when empty; "עוד לא כתבו" | Existing | Existing | - | After the game: what they wrote |
| Info layer | Read again | Section left out if there is none | - | Text works offline, video may not | Same | Back to work |

Private page order while `teacherRead` or `rateAgain` runs: proposals to read come first. Within them: worth a look, not checked, passed, approved.

Teacher in a round: status "8 מתוך 12 קבוצות כבר כותבות"; when all are writing, the existing "אפשר להמשיך". Nothing moves by itself before the clock.

### Edge cases

| Case | What happens |
|---|---|
| Student returns with *almost* the same name | The late question catches it; she picks the person. If they already joined as new: "זה אותו תלמיד כמו…" |
| Someone claims another student's name | Nothing moves until she approves. Denied: existing text, joins under another name |
| Two phones claim one name | Two rows. Approving one removes the other with "denied" |
| Old phone is still active when she approves | It shows "הדיון ממשיך במכשיר אחר" |
| Return during mixing or dealing | `not-now`; the client tries again until the work ends |
| Class part moves from round to write while a group writes | The writer's screen must not remount |
| Text changes between her reading and her press | `text-changed`: that one stays, the new text is shown |
| AI check does not answer | `unchecked`: stays out until she decides, marked for her |
| She stops the clock in `teacherRead` | The class waits; plus one minute works |
| Phone is killed, no leave event | No away mark; "not started" still shows it. Known limit |
| Student leaves for a moment | Shown only after 20 s away |

### The mark (G)

- Written on `visibilitychange`: once when hidden (`awayAt`), once when visible (cleared). At most 20 writes per phone per game; after that the phone stops writing.
- "Not started" is computed on the page with no writes, only after half of the part has passed: no side chosen, no need sent, no pick, no rating, or the group sent nothing.
- Shown only on the private page. No count on the stage, no sound, no history, not in results, no score.

## 8. Findability

Waiting stage: up to 40 names, sorted by name, all visible at once. Private page: students by name; proposals by what needs her. Picking who returns: names in the game that match most closely first, then all by name. No search is needed for one class.

## 9. Build lanes

**Lane 0, contract (one commit, before the others).** `S/`: types in 2.1, parts and rules in `gamePlan.ts` and `buildPlan.ts`, actions and refusals in `needsCallables.ts`, signature of `pace.ts`; all keys of section 3 in seven languages; empty cases in `N/fn_classNeedsStudent.ts` and `N/fn_classNeedsTeacher.ts`; `WaitingStage` moved out of `A/views/teacher/needs/stages.ts` to its own file. After it, the locale files and both `fn_` files are closed to the lanes.

| Lane | Server files | App files |
|---|---|---|
| 1 Names and return (A, B) | `F/fn_classSaveName.ts`, `F/registration/*SeatClaim*`, `F/classStudentCount.ts`, `N/seats/*`, `N/actions/lateJoin.ts`, new `returnStudent.ts`, `renameStudent.ts` | `NameGate`, `saveName`, `studentGate`, `SeatMoved`, `consoleHelpers.rosterStudents`, `WaitingStage`, new name sheet and return row, `NavBar` |
| 2 Own pace and explanation (C, F) | `S/{pace,speaking,pen,clock,guiding}.ts`, `N/engine/*`, `N/actions/{pen,groupQuestion,moveStudent}.ts`, `N/questions/*`, new `floor.ts` | `steps/{Round,MyNeed,WriteNeed,OurProposal,WriteProposal,Guiding,ChooseQuestion}`, new `Explain`, `speakerView`, `clockView`, `GroupsStage`, `NeedsStages`, `statusLine` |
| 3 Teacher check and mark (D, G) | `N/steps/rate.ts`, `N/rating/*`, `N/proposals/*`, `N/ai/entry*`, `N/actions/{hideProposal,groupAtWork,sendProposal}.ts`, new `approveProposals.ts`, `returnProposal.ts`, `firestore.rules` | `NeedsTexts`, `ProposalStage`, `RateStage`, `MoreMenu`, `GroupSheet`, `teacherMoves`, `teacherProposals`, `steps/Rate`, new waiting screen and away-mark writer |
| 4 Info (E) | none | `NeedsFrame`, new info layer |

Shared files with one owner: `statusLine` lane 2 (lane 3 gives it a function to call); `NavBar` lane 1 (its primary comes from `teacherMoves`, lane 3); `registry.ts` lane 2. Merge order: 0, 2, 3, 1, 4.
Lane 1 needs `groupPaceOf` only through its signature: replacing a uid must also replace it in `pace.spokenUids` and `pace.speakerUid`.
Release: rules and functions first, then the site, and not while a class is playing.

Must be tested: an old game without the new rules plays as before; `groupPaceOf` for groups of 1, 2, 3 with stop, plus one minute, step back and a late student; two `takeFloor` at once; every row of 2.5; the in-play rule in 2.4; a student cannot read `classAwayMarks` or another group's proposal.

## 10. Open questions and assumptions

| Question | Default in this spec | If the answer is other |
|---|---|---|
| She does nothing in the check | The class waits for her (Tal: "nothing reaches the class until she lets it") | - |
| May a student change the name during the whole game? | Yes, while it is live; still unique | Close it after the groups are made |
| Ask every late arrival "כבר הייתם במשחק הזה?" | Yes, one extra tap | Only exact names are caught, as today |

Assumptions: 20 to 40 students; her phone, if she uses it, is signed in with the same account; the entry check can tell a joke well enough to mark it, never to refuse it.
The mix writes raw needs back by document id (`rawNeedStore.markJoined`), so a return during it would lose the join: that is why `not-now` exists.

## 11. Handoff to UX

Fixed here: objects, words, order of sections, what the stage may show, one control for info, one press for the turn.
Yours to decide (`ux-ui-architect`, `ui-design-system-architect`): how 40 names sit on the stage; where "מידע" sits beside the clock on a small phone; how the pass control avoids a tap by mistake; how a return request appears on the bar without covering the stage; how a mark looks neutral; how the four proposal states differ without relying on colour alone.
