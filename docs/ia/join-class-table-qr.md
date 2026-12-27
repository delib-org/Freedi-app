# Class: Groups the students open (QR on a phone): IA spec

Status: implemented
Date: 2026-12-27
Card: Trello AWWG2n4f
Supersedes: nothing. Extends step 4 of `join-class-needs-game.md` and the rules line of `join-class-game-planning.md` §7.1. The `join-class-no-device.md` flow stays out of this kind of game (needs-game C11).
Basis: read from the code on `dev` (b8d8b201b). Nothing was run.

**In one paragraph.** A new planning rule says who divides the class: the computer (today, the default) or the students. In the second, step 4 opens with every phone saying "no group yet". One student taps "פתיחת קבוצה" and the phone shows a QR and a four-digit group code. The others scan it with the phone's camera, or type the code. When the step ends, the server places everyone still without a group. The teacher follows on the existing groups stage and moves students with the existing group sheet.

**Decided by Tal:** the teacher chooses between the two ways; one student opens and the others scan a phone; no printed QRs; sides may be less mixed; the teacher can still move students. **[A1] to [A14]** mark this spec's assumptions, collected in §9.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Student (12-15, own phone, no sign-in, weak network) | Be in one group with the people at the table before the time ends | Any side; any hint that a group is or is not mixed; another group's code or members |
| Student who arrives during step 4 | Name, then straight into the group whose QR was scanned | The same; no extra question first |
| Teacher (her screen is projected) | See groups fill, help whoever is left, end early | Sides, including "this group is all on one side" |
| Class watching the stage | Know what to do now and how many are still without a group | Names of students without a group, unless the teacher opens a group's sheet [A1]; group codes |

## 2. Object model
| Object | Meaning | Cardinality | Lifecycle |
|---|---|---|---|
| Group division (rule) | Who divides the class | 1 per plan, copied to the game | `computer` or `students`; in the game it may only go from `students` to `computer` |
| Group | The existing group. No owner: the opener has no extra rights [A2] | 0..n per game; a student is in 0..1 | open (has places) → full → closed (step over). Gone when its last member leaves |
| Group code | Four digits that let a phone into one group. The QR carries the same code | 1 per group, unique within the game | valid while step 4 is on and the group has members |

**Size.** A group is full at "תלמידים בקבוצה" (`tableSize`). One more may join a full group only when they are the last student without a group and no group has a free place. By the students' own action a group never passes `tableSize + 1`. The teacher may exceed this with a move, as today.

**Mapping onto the Statement tree.** None. As in the whole needs game, groups are operational documents (`classTables`), not Statements.

### 2.1 Data
| What | Where | New? |
|---|---|---|
| `groupsBy?: string` (`'computer'` or `'students'`; absent = computer) | `ClassGameSettingsSchema`, then `GameRulesSchema` through `needsRulesOf`; read in the game as `game.plan.rules.groupsBy` | NEW, plain optional string, never a picklist |
| `groupCode?: string` | `ClassTable` | NEW. Only the group's members and the lesson's teacher can read that document, so no rules change is expected |
| Name, number, size of every group | `ClassNeedsGame.groups` | exists. **Never put the code here:** any signed-in user can read the game doc |
| A student's seat | `subscription.tableId` | exists. Leaving clears it |

### 2.2 Actions
All go through the server. Clients cannot write `classTables` or the game doc. One transaction must decide "is there a place", or two phones take the last one. The server's clock decides whether the step is still on.

| Action | Callable | Does | Asked twice |
|---|---|---|---|
| `openGroup` | `classNeedsStudent` | New group with a free name, a code and this student | Already in a group: answers ok, opens nothing |
| `joinGroup { groupCode }` | `classNeedsStudent` | Puts the student in that group, taking them out of another in the same write | Already there: ok |
| `leaveGroup` | `classNeedsStudent` | Takes the student out; an emptied group is gone and its code dies | Not in a group: ok |
| `moveStudent` | `classNeedsTeacher`, exists | Unchanged. If it empties a group, that code dies too | exists |
| `seatAgain` | `classNeedsTeacher`, exists | In a `students` game it also sets the game's `groupsBy` to `computer`, then deals everybody | exists |

New refusals in `NEEDS_REFUSAL`: `groupFull` (`'group-full'`), `groupNotFound` (`'group-not-found'`). Existing ones reused: `notNow`, `notLive`, `groupsWrite`.

### 2.3 When step 4 ends (by the clock or by the teacher)
The step's `close` does this once, for a `students` game:
1. Nobody opened a group: the computer divides the whole class, exactly as today.
2. Groups of one dissolve. Their students count as without a group [A3].
3. Students without a group fill free places first, in groups below the size [A4], choosing among them by today's latecomer rule.
4. Two or more still left: the computer makes new groups from them, by today's deal.
5. Exactly one left: joins the smallest group as one more.

So nobody is alone unless the class has one student. If any group has already written a proposal (the class came back to step 4), rule 2 is skipped.

## 3. Labels
All keys in the app's 7 locale files. (?) = needs a native read.

| Concept | EN label | HE label | i18n key | Route segment | Code type | Synonyms to retire |
|---|---|---|---|---|---|---|
| Group division | How the class is divided into groups | איך מתחלקים לקבוצות | NEW `plan.rules.groups_by` | none | `groupsBy` | ערבוב, מיקס: "ערבוב" is only for mixing the needs |
| By the computer | The computer divides | המחשב מחלק | NEW `plan.rules.groups_by_computer` | none | `'computer'` | המערכת |
| By the students | Students open groups | התלמידים פותחים קבוצות | NEW `plan.rules.groups_by_students` | none | `'students'` | יוצרים, מקימים |
| Its help line | One student opens a group and shows a QR, and the others scan it. Groups may have fewer different opinions. | תלמיד אחד פותח קבוצה ומראה קוד QR, והאחרים סורקים. ייתכן שיהיו בקבוצה פחות דעות שונות. | NEW `plan.rules.groups_by_help` | none | none | none |
| Open a group | Open a group | פתיחת קבוצה | NEW `needs.group.open` | none | `openGroup` | יצירת קבוצה |
| Opening, in progress | Opening a group | פותחים קבוצה | NEW `needs.group.opening` | none | none | none |
| Join a group | Join the group | הצטרפות לקבוצה | NEW `needs.group.join` | none | `joinGroup` | כניסה לקבוצה |
| Joining, in progress | Adding you to a group | מצרפים אותך לקבוצה | `needs.late.joining` (exists) | none | none | none |
| Leave | Leave the group | יציאה מהקבוצה | NEW `needs.group.leave` | none | `leaveGroup` | עזיבה, ביטול |
| Group code | Group code | קוד הקבוצה | NEW `needs.group.code` | `?group=` | `groupCode` | "קוד" alone: the class's six digits are "קוד הכיתה" |

**Phone, no group yet (S4a)**
| Message | EN | HE | Key |
|---|---|---|---|
| State | No group yet | עוד בלי קבוצה | `needs.group.none` (exists) |
| What to do | One of you opens a group. The others scan the code from that phone. | אחד מכם פותח קבוצה. האחרים סורקים את הקוד מהטלפון שלו. | NEW `needs.group.how` |
| Scan | To join: open the phone's camera and point it at the code | כדי להצטרף: פותחים את המצלמה בטלפון ומכוונים אל הקוד | NEW `needs.group.scan` |
| Cannot scan | Can't scan? Type the group code | לא מצליחים לסרוק? מקלידים את קוד הקבוצה | NEW `needs.group.type_code` |
| Reassurance | Anyone still without a group will be added to one when the time ends | מי שיישאר בלי קבוצה יצורף לקבוצה בסוף הזמן | NEW `needs.group.leftover` |

**Phone, in a group (S4b)**
| Message | EN | HE | Key |
|---|---|---|---|
| Title | Your group | הקבוצה שלך | `needs.group.mine` (exists) |
| Show it | Show the code to the people sitting with you | מראים את הקוד למי שיושב איתכם | NEW `needs.group.show_code` |
| Count | {{n}} of {{max}} in the group | {{n}} מתוך {{max}} בקבוצה | NEW `needs.group.count` |
| Alone | Nobody has joined yet | עוד אף אחד לא הצטרף | NEW `needs.group.alone` |
| Full | The group is full | הקבוצה מלאה | NEW `needs.group.is_full` |

**Phone, answers and name form**
| Message | EN | HE | Key |
|---|---|---|---|
| Full, refused | This group is full. Join another group or open one | הקבוצה הזאת מלאה. מצטרפים לקבוצה אחרת או פותחים קבוצה | NEW `needs.group.refused_full` |
| Wrong, old or dead code | We didn't find a group with this code. Check it, or open a group | לא מצאנו קבוצה עם הקוד הזה. בדקו אותו, או פתחו קבוצה | NEW `needs.group.refused_not_found` |
| Step over | Dividing into groups has ended | החלוקה לקבוצות הסתיימה | NEW `needs.group.refused_over` |
| Call failed | That didn't work. Try again | זה לא עבד. לנסות שוב | `turn.action_failed` (exists) |
| Placed at time end | We added you to a group · Got it | צירפנו אותך לקבוצה · הבנתי | `needs.late.seated`, `needs.late.go` (exist) |
| Name form, from a group QR | Write your name and join the group | כותבים שם ומצטרפים לקבוצה | NEW `opening.name_group` |
| Name form, second line | Already in the game on another page? Go back to it and type the group code there | כבר נכנסתם למשחק בדף אחר? חזרו אליו והקלידו שם את קוד הקבוצה | NEW `opening.name_elsewhere` |

**Teacher and stage**
| Message | EN | HE | Key |
|---|---|---|---|
| Stage instruction | One student opens a group. The others scan the code from that phone. | תלמיד אחד פותח קבוצה. האחרים סורקים את הקוד מהטלפון שלו. | NEW `needs.stage.open_groups` |
| Stage, size | Up to {{n}} students in a group | עד {{n}} תלמידים בקבוצה | NEW `needs.stage.group_size` |
| Without a group | {{n}} without a group yet | {{n}} עוד בלי קבוצה | NEW `needs.stage.none_count` |
| Status line | {{k}} of {{n}} in groups | {{k}} מתוך {{n}} בקבוצות | `needs.status.seated` (exists) |
| Step card, step 4 | One student at each table opens a group and the others scan the code. Whoever is left is added when the time ends. | תלמיד אחד בכל שולחן פותח קבוצה והאחרים סורקים את הקוד. מי שנשאר מצורף בסוף הזמן. | NEW `needs.peek.tables.body_students` |
| Step card, step 3 | Each student marks alone where they stand. | כל אחד מסמן לבד איפה הוא עומד. | NEW `needs.peek.side.body_students` |
| Going back to step 4 | The groups are kept, and students can join and leave again. | הקבוצות נשמרות, ואפשר שוב להצטרף ולצאת. | NEW `needs.peek.back.tables_students` |
| Divide again, body | The computer will divide everyone into new groups. The groups the students opened will be cancelled. | המחשב יחלק את כולם לקבוצות חדשות. הקבוצות שהתלמידים פתחו יתבטלו. | NEW `needs.again.body_students` |
| Move, add, divide again | (existing) | העברה לקבוצה אחרת · צירוף מי שבלי קבוצה · חלוקה מחדש | `needs.sheet.move`, `needs.sheet.add`, `needs.more.seat_again` |

**Texts that must not appear in a `students` game:**
- `needs.group.mixed` and `needs.stage.groups_note` ("students who chose different sides"). They are untrue here, and in a pair they give away the other student's side.
- `needs.group.sit` ("get up and sit together"): they already sit together.
- **"שולחן {{n}}"** on the phone card, the phone badge, the stage card and the sheet title. The number says nothing about the real table and would send children walking. The group's name is enough. Exception: with more than 24 groups names repeat, so the number stays [A5]. The route `/t/:mid/table/:n` is unchanged.

## 4. Hierarchy (per role)
Role: teacher
```
0 /t  Home
1   /t/plans/:planId  Game plan
2     Editor, last step "זמנים"
3       Rules line → "שינוי" → איך מתחלקים לקבוצות        NEW, the only place to choose
2     /t/:mid  Game screen, step 4: groups stage          changed content
3       Group sheet (move, add)                           exists
3       עוד → חלוקה מחדש                                   exists
```
Role: student
```
0 /m/:mid  The class's current step
1   S4a  No group yet      NEW
1   S4b  Your group        changed: code, count, leave
0 /m/:mid?group=1234       the same screen, entered through a group's QR
```

## 5. Navigation model
- **Where the teacher chooses.** One place: the rules line of the plan editor, a fifth fact beside group size [A6]. Default: the computer. The start page does not ask, and shared plans carry the rule. During the game the only change is the existing "חלוקה מחדש", which hands the division to the computer. That is her way out if the class cannot manage.
- **Student, global:** none. The class's step moves the phone, as everywhere in the game.
- **Student, back:** S4b → "יציאה מהקבוצה" → S4a, with no confirm. A wrong group needs no leaving: scanning or typing the right code moves the student at once [A7].
- **Deep link.** The QR holds `/m/:mid?group=<code>`. It names the game, so there is no code lookup and one request less on a weak network. The parameter survives the name form, a reload and a pause. It is removed from the address as soon as the server answers, so a reload never re-joins a group the student left.
- **Who scans, and what opens:**

| Who scans | What opens |
|---|---|
| In the game, no group | S4b, in that group |
| In the game, in another group | S4b, moved to that group. If the new group refuses, the student stays where they were |
| Already in that group | S4b, nothing changes |
| Not in the game yet | Name form with `opening.name_group`, then S4b. The side is not asked [A8]: such a student counts as "middle", today's rule for no answer |
| Someone from another class | The same as a new student. Without a sign-in the app cannot tell them apart, and the class QR has the same limit. The name form is the pause; the teacher sees the name in the group. Their own game stays open in its own tab |
| Anyone, after step 4 | Has a group: the class's current step with "החלוקה לקבוצות הסתיימה". Has none: the same line, then the existing late path, which seats them by itself |
| Anyone, game paused or ended | The existing paused or ended screen. After a pause the join is tried again |
| A game the computer divides | The parameter is ignored and removed |

**The one real trap: another browser.** The phone's camera opens the default browser. A student who entered in another browser, or in an installed app, arrives there as a new person. The first identity would then be seated later as a ghost member who gets speaking turns. Hence `opening.name_elsewhere` on the name form: typing the code in the page already open always works.

## 6. Task flows
Role: student, task: open a group (1 step)
1. S4a, "פתיחת קבוצה" → S4b shows the QR and the code. Every member's phone shows them, not only the opener's [A9].

Role: student, task: join by scanning (2 steps)
1. The phone's camera: point at the QR and tap the link it offers.
2. S4b opens in the group. A new student writes a name in between (3 steps).

Role: student, task: join by typing (2 steps)
1. S4a: type four digits.
2. "הצטרפות לקבוצה" → S4b.

Role: teacher, task: choose the way (3 steps, once per plan)
1. Editor, step "זמנים": "שינוי" on the rules line.
2. "איך מתחלקים לקבוצות" → "התלמידים פותחים קבוצות".
3. "סיום ושמירה".

Role: teacher, task: help a student without a group (2 steps)
1. A group's card.
2. "צירוף מי שבלי קבוצה" → the name. The list exists today.

Role: teacher, task: end early (1 step)
1. The bar's existing button, "פתיחת השלב הבא". No question about students without a group: the server places them. More time is the existing "+ דקה".

**Latecomers.** During step 4 they scan the class QR on the stage and get S4a, or scan a group's QR directly. From step 5 on, today's late path is unchanged, including its side question.

**Going back to step 4.** Groups are kept and codes work again, unless a group has already written a proposal. Then S4b shows the group without a code and without "יציאה".

## 7. Screen inventory
| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| S4a No group yet | `/m/:mid` | Open a group or join one | This is the empty state | "פותחים קבוצה" or "מצרפים אותך לקבוצה"; buttons wait. Frame and clock stay | Refusal text above the actions, typed code kept. Failed call: "זה לא עבד. לנסות שוב". Offline: `needs.net.offline`, press again when back | Paused or ended: existing screens | Becomes S4b |
| S4b Your group | `/m/:mid` | Show the code; see who is in | Alone: "עוד אף אחד לא הצטרף" | Digits show at once; the QR when drawn; names when read | QR not drawn: the digits are enough. Offline: the code stays on screen and others can still use it | Moved by the teacher: shows the new group | Full: code replaced by "הקבוצה מלאה". Step over: the next step |
| Name form, from a group QR | `/m/:mid?group=` | Get a name, then join | Prefilled with the last name, per card blAOdcXq | existing | existing | existing | S4b, or S4a with the refusal |
| Added at time end | `/m/:mid` | Say which group the server chose | none | "מצרפים אותך לקבוצה" | "עוד רגע. ממשיכים לנסות" (exists) | none | "הבנתי" or 20 s, then the step |
| T4 Groups stage | `/t/:mid` | See groups fill, spot who is left | No group yet: instruction, size, "{{n}} עוד בלי קבוצה" | Numbers show "…" until read | Refused move: on the bar (exists) | `NotYourLesson` (exists) | Everyone in: the "without a group" line disappears |
| T4 card | on the stage | One group: name, "{{n}} מתוך {{max}} בקבוצה", names | An emptied group is not shown | Names pending | none | none | Opens the sheet |
| Rule field | plan editor | Choose who divides | Default: computer | existing save path | existing field error | existing | Shown as a fact on the rules line |

**Expired QR.** A code has no timer. It dies when the step ends, when the group empties, or when the teacher divides again. A dead code during the step reads "לא מצאנו קבוצה עם הקוד הזה"; after the step, "החלוקה לקבוצות הסתיימה".

"Added at time end" must also appear for a student whose group of one was dissolved, and for one seated within the 2-second grace of `lateSeat.ts`. Today that second student would see no card.

## 8. Findability
- Stage: groups in the order they were opened, so a card never jumps. No search: at most a class.
- Phone: no list of groups. Finding a group is a social act at the table; a list would let anyone join from across the room.
- Students without a group: the existing list in the group sheet.

## 9. Open questions and assumptions
**Assumptions (Tal did not decide these)**
- A1 The stage shows how many are without a group, not who. Today it lists names for a few seconds; here it would be two minutes of naming children nobody has joined with.
- A2 The opener has no special rights and cannot remove a member. The teacher moves.
- A3 A group of one dissolves when the step ends.
- A4 Students left over fill groups with free places before new groups are made.
- A5 The table number is hidden in this mode.
- A6 The choice is made in planning only.
- A7 Joining another group moves the student without a confirm.
- A8 A new student during step 4 is not asked for a side.
- A9 Every member's phone shows the code.
- A10 Four digits, unique within the game.
- A11 Step 4 keeps its suggested 2:00.
- A12 The step does not end by itself when everyone is in a group.
- A13 The Choose a side step stays in this mode, because the server uses sides for the leftovers.
- A14 The teacher is not told that a group may be one-sided. She must never know sides.

**What the code needs so this does not break**
- `seatsLatecomers()` is true as soon as one group exists. In this mode it must be false during step 4, or the first opened group throws everyone else into the late path. `lateJoin` must refuse then too.
- The seating step's `work` divides the class on entry. In this mode only its `close` may seat.
- `needsGroups` refuses step 5 while there are no groups. From step 4 in this mode it must not, or the teacher is stuck when nobody opened one.
- "חלוקה מחדש" is offered only when groups exist. In this mode it must be offered from the start of step 4.
- `classGameSnapshot.ts` copies settings field by field. `groupsBy` must be added there, or it is lost between plan and game.
- `openTable()` reuses an emptied table. It needs a fresh code, or an old QR opens a different group.
- The QR encoder is a separate download. Fetch it with the other steps while students wait.
- Every join writes the one game doc. Test 30 joins within 20 seconds.

**Existing issue, outside this card.** Today's `needs.group.mixed`, in a computer-made group of two, tells each student that the other chose a different side.

**Left out:** a scanner inside the app; printed table QRs; a list of open groups; renaming a group; the opener removing members; a teacher button for an empty group; joining a chosen group after step 4; switching from computer to students during a game; detecting students from another class.

**Open questions** (answered for this build: 1. planning only; during the game "divide again" hands the division to the computer. 2. yes, the server may add students who are left to groups with free places. 3. the stage shows a number, not names.)
1. Should the teacher also be able to switch to "התלמידים פותחים קבוצות" during the game, at step 4? The spec says planning only. Yes adds one item to "עוד" and one server action.
2. When friends stop at 2 of 4, may the server add leftover students to them? The spec says yes. No means more small groups and a different end-of-step rule.
3. Is a number enough for "without a group" on the projected screen, or do you want the names, as in "מחכים לבחירה של"? Names change the stage.

## 10. Handoff to UX
**Fixed by this spec:** the one place of the choice and its default; the two student screens and their actions; the code on every member's phone; what a scan opens for each person; what happens at time end; the labels; the texts and the table number that must not appear; no names of ungrouped students on the stage; the routes.

**For ux-ui-architect and ui-design-system-architect to decide:** how "open" and "join" share S4a so that a table does not open four groups; how large the QR is beside the digits and the member list on a small phone; how the code entry looks; how a refusal is shown without blame; how a card shows free places and "full" without relying on colour; how a new member's arrival is noticed; how the class QR on the stage is kept from being mistaken for a group's QR; reading direction of the digits in Hebrew.
