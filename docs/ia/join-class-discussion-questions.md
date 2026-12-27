# Class: investigation questions in the needs game — IA spec

Status: draft
Date: 2026-12-27
Extends: `join-class-needs-game.md`, `join-class-game-planning.md`. This spec reverses one line of the planning spec, §7.1: "Not in the kind-A editor: … investigation questions, 'students may add a question', turns".

Read on `dev` at 48f270e3e. **[I]** marks what I inferred or propose. Unmarked statements about today's behaviour were found in code or docs. Nothing was run.

**Why it "disappeared":** it was not deleted. The old game kind still has it and is still offered at creation (`OFFERED_KINDS`). The needs game was specified without it.

**Fixed by Tal:** (1) the teacher chooses the place: before needs (default), or after picking needs and before the group proposal; (2) in each round the first student of the group to tap chooses a teacher's question, or writes one if allowed, and groups may differ; (3) speaking is in automatic timed turns.
**Fixed by engineering:** 0 rounds = the step does not exist; existing plans and running games do not change.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Student (12–15, own phone) | Know which question the group talks about, and when it is my time | Who wrote a student's question; another group's written question |
| Teacher (not technical; her screen is projected) | Plan it in under a minute; in class, do nothing unless something is wrong | On the stage: the text of a student's question, or its writer |
| Class watching the stage | See that groups are choosing, then talking, and the time left | The same |

## 2. Object model
| Object | Meaning | Cardinality | Lifecycle |
|---|---|---|---|
| Step "investigation questions" | One optional game step | 0..1 per game | absent (0 rounds) → upcoming → current → done |
| Round | Choose one question, then everyone speaks once | 1–3 per step | choosing → speaking |
| Teacher's question | Written in planning | 0..n per plan | per group: free → asked |
| Our own question | Written by a student for their group's current round | 0..1 per group per round | typing (phone only) → checked → chosen, or refused; may be hidden by the teacher |
| Chosen question | What this group talks about in this round | 1 per group per round | none → chosen (by a student, or by the system at time end) |

**Mapping.**
- The teacher's questions already have a place: `snapshot.questions`, every entry whose `classRole` is not `challenge`. An absent role also means guiding.
- When a game starts they should be copied into the game doc, as the main question is, so a phone needs no extra query. **[I]**
- Chosen questions and students' questions are operational data, not Statements, for the reason in architecture §2.6. **[I]**

**New settings [I]** (plain numbers and strings, never a picklist):
| Setting | Value | When absent |
|---|---|---|
| `settings.questionRounds` | 0–3 | 0 |
| `settings.questionsPlace` | `beforeNeeds` / `beforeProposal` | `beforeNeeds` |
| `settings.allowOwnQuestions` (exists) | true / false | true, as `allowOwnQuestionsOf` reads it today |
| `snapshot.steps[key=guiding].seconds` | time to choose, per round | 60 |

**Plan shape [I]:** step key and type `guiding`. Its parts are the pair `ask` (timed) + `round` (timed), repeated once per round. Do not reuse the part keys `pick` or `choose`: `statusLine.ts` reads `pick` as "choosing needs".

## 3. Labels
| Concept | EN | HE | Key | Code | Do not use |
|---|---|---|---|---|---|
| The step, and the planning tab | Investigation questions | שאלות חקירה | `step.tableTalk` (exists); NEW `plan.steps.name.guiding`, `needsEditor.step.questions` with the same words | `guiding` | שאלות לדיון, השאלות לשולחנות, שאלות מנחות |
| A round | Round {{n}} of {{max}} | סבב {{n}} מתוך {{max}} | `console.turn_n` (exists; teacher words); NEW `needs.questions.round` for phones | `questionRounds` | תור, שלב |
| Teacher's questions | The teacher's questions | השאלות של המורה | `question.teacher_list` (exists) | `classRole: guiding` | — |
| A student's question | Our own question | שאלה משלנו | `question.add_own` (exists) | `ownQuestion` | "השאלה שלי" |
| The question being talked about | The question on the table | השאלה שעל הפרק | `turn.question_label` (exists) | `chosenQuestion` | "השאלה" alone |
| The game's main question | The question to solve | השאלה לפתרון | `plan.challenge.title` (exists) | `challenge` | — |

- **Why "שאלות חקירה":** it is already the app's name for exactly this (old game's step, planning part, singular "שאלת חקירה" in the lesson-settings glossary). A new name would be a synonym, and "שאלות לדיון" sits too close to "שאלה לשיחה", which Results already uses.
- **The clash with "השאלה":** the planning tab "השאלה" stays the main question. In this step the word never stands alone as a title.
- **סבב keeps its meaning** (everyone speaks once); here each one is about one question.

## 4. Hierarchy
Role: teacher, planning (home `/t`)
```
0 /t
1   /t/plans
2     Editor …/games/:gameId
3       1 השאלה
3       2 הצדדים
3       3 סרטון
3       4 שאלות חקירה          NEW, optional
3       5 זמנים                (last, as today)
```
Role: teacher, game screen `/t/:mid`: no new route. One more circle, one more stage, one more action in the group sheet, one more section in "מה כתבו".
Role: student `/m/:mid`: no new route.
```
0 The class's step
1   שאלות חקירה, round n: choosing › speaking   (repeated per round)
```

## 5. Planning editor
### 5.1 A tab of its own, fourth of five
- The editor is built as one question per screen, so a questions list inside "השאלה" would mix the main question with these on one screen.
- "זמנים" stays last because it shows the resulting total and what is missing.
- With 0 rounds the tab shows one control and "הבא". Its mark reads "רק אם רוצים" (`needsEditor.optional`, exists), not a check mark. **[I]**

### 5.2 Controls, in this order
| # | Control | Default | Shown |
|---|---|---|---|
| 1 | How many rounds: − 0 + (0 to 3) | 0 | always |
| 2 | The questions: list with add, edit, delete, reorder | empty | rounds > 0 |
| 3 | Students can write their own question: on/off | on | rounds > 0 |
| 4 | When: before the needs / before the group proposal | before the needs | rounds > 0 |

- Text only per question. The old hint field is not offered; a stored hint is kept and not shown.
- "+ שאלה" stops at 8 questions, so the phone list stays short. A plan that already holds more shows them all. **[I]**
- Going back to 0 rounds hides controls 2–4 and deletes nothing.
- A plan made by copying may already hold such questions. With `questionRounds` absent they stay unused, and appear once rounds > 0.
- The preview shows the choosing screen with the teacher's own questions.

### 5.3 Times
- "שאלות חקירה" becomes a row at its chosen place. Later steps renumber.
- Two settings: **time to choose a question** (per round, default 1:00) and **speaking time per student**, the setting the other rounds already share.
- Row length = rounds × (time to choose + students in a group × speaking time + 5 s between two turns). `stepRowsOf` reads only the first round part today, so it must sum them.
- With defaults, one round adds 4:10: 37:50 becomes 42:00 and the fit line warns "2 דקות מעל 40". This warns and never blocks (existing rule).
- `needsEditor.times.speak_help` names one other step ("גם בשלב {{n}}"); it must name all the others.

### 5.4 What blocks starting
One new gap, `guidingQuestions`, in the shared `planReadiness`, so the editor and `classStartLesson` agree.
| Rounds | Students may write | Non-empty questions | Result |
|---|---|---|---|
| 0 | any | any | ready |
| 1–3 | on | any, even 0 | ready |
| 1–3 | off | 0 | **gap** |
| 1–3 | off | fewer than rounds | **gap** |
| 1–3 | off | at least as many as rounds | ready |

The gap shows on the tab ("חסר"), under the list, and in the last step's "missing" list. It links to the list.

## 6. Student screens
All on `/m/:mid`, inside the existing frame (step name, step n of total, class clock, badge). A line gives the round, and the read-only marker reads בוחרים שאלה › מדברים.

| # | State | Shows | The one action | Leaves when |
|---|---|---|---|---|
| A | Choosing | "בחרו שאלה"; the free teacher's questions, then "+ שאלה משלנו" if allowed | Tap a question. The tap chooses for the group, with no confirm | Someone chose, or time ended |
| A2 | Writing our own (opened from A) | One field; a way back to the list | Send | Accepted → B; refused → stays, text kept, says why |
| B | Chosen, clock still running | The question; "think what you will say" | None | The class clock ends |
| C | My time | The question; "הזמן שלכם" with my countdown | None: speak | My time ends |
| D | Someone else's time | The question; who is speaking; "התור שלכם בעוד…" or "כבר דיברתם" | None: listen | The next turn |
| E | Everyone spoke, time left | The question; "ממשיכים לדבר יחד עד שהזמן נגמר" | None | The class clock ends |
| F | Next round | State A again, round n+1, without this group's asked questions | as A | — |

C, D and E are today's `Round` screen with the question added above it. After the last round the class's next step opens.

**Someone else chose first.** Every phone of the group moves to B. A student who had tapped or was typing also reads "מישהו אחר בקבוצה כבר בחר". No name. Unsent text stays on that phone and is offered in the next round's field.

**First valid choice wins.** A written question counts only once the language check passes (up to 5 seconds). A tap on a teacher's question meanwhile wins.

**Edge cases**
| Case | What happens |
|---|---|
| Time ended, nobody chose | The group gets the first teacher's question it has not discussed, in the teacher's order. The screen says "לא נבחרה שאלה, אז זו השאלה שלכם". Speaking starts on time |
| Same, and no teacher's question is free | The group talks about the question to solve |
| Unsent text when time ends | Not taken (unlike a need): it has not been checked and speaking must start |
| All teacher's questions were asked, writing allowed | The list is replaced by "השאלות של המורה נשאלו. כתבו שאלה משלכם" and the open field |
| All asked, writing off | Cannot happen from planning (§5.4). If it does, the "nobody chose" rule applies |
| Alone in a group | Chooses as usual. No turns: the question and "אתם לבד בקבוצה. חשבו מה הייתם עונים" |
| Latecomer, group choosing | Late path (side; also 3 needs if the class already picked), then state A or B like everyone |
| Latecomer, group speaking | Seated, sees the question, speaks last if time is left (existing rule) |
| Student moved to another group | Sees the new group's question at once |
| Choice not saved | Stays on the list and says "זה לא עבד. לנסות שוב" (`turn.action_failed`) |
| Reload | Lands on the same state with the same time left |
| Teacher stops the clock | Turns stand still; choosing stays possible |

**Tap counts:** choose a teacher's question: 1. Write one: 3 (open, type, send). Everyone else: 0.

## 7. Teacher's game screen
### 7.1 Stage
| Part | Heading | Group card |
|---|---|---|
| Choosing | "כל קבוצה בוחרת שאלה אחת" + round n of max | Name, table, members, and "בוחרים שאלה" or "בחרו" |
| Speaking | "על מה כל קבוצה מדברת" + "השם המודגש מדבר עכשיו." | The question's text if it is the teacher's; only "שאלה משלנו" if a student wrote it; the speaker is marked (existing) |

### 7.2 Bar
- **Circles:** one per step in the plan, so 10 instead of 9. The bar, the popup and "שלב n מתוך" already count from the plan. The rounds are inside one circle, never circles of their own.
- **Popup:** existing pattern, with a new description and a new back note.
- **Status line:** choosing: "{{k}} מתוך {{n}} קבוצות בחרו". Speaking: "סבב {{n}} מתוך {{max}}".
- **Primary button:**
  | Class is at | Label | Does |
  |---|---|---|
  | Choosing | מעבר לסבב הדיבור | Opens speaking; groups with no question get one (§6) |
  | Speaking, not the last round | לשאלה הבאה | Opens the next round's choosing |
  | Speaking, last round | פתיחת השלב הבא: {{name}} | Existing |

  Today every `round` part is labelled "מעבר לכתיבה", which would be wrong here. The server's `endsByTeacher` must also accept the choosing part.
- **Moving into the step:** refused with "עוד אין קבוצות" as elsewhere. Placed before the proposal, it is also refused with "עוד אין צרכי כיתה".
- **Going back to this step:** the rounds start again from 1 and every question is free again. Earlier choices stay readable in "מה כתבו". **[I]**

### 7.3 Group sheet
As today, plus one line, "השאלה שעל הפרק", with the same content as the stage card. If a student wrote the question there is one button, "הסתרת השאלה".

### 7.4 An improper student question
1. **Before anyone sees it:** the language check used for needs and proposals. Refused: only the writer is told; the text goes to "מה כתבו" under "לא התקבלו בגלל השפה".
2. **Check did not answer:** the question is accepted and marked "כדאי לבדוק" in "מה כתבו".
3. **It passed but she objects:** "הסתרת השאלה", from the group sheet (2 taps, no text shown) or beside the text in "מה כתבו". While choosing, the group chooses again. While speaking, the group moves at once to the replacement question of §6 and turns continue.

There is no "show again". The group reads "המורה החליפ/ה את השאלה" (?).

## 8. Privacy
- **The group** sees "שאלה משלנו" and the text, never who wrote or chose it. Friends at the table may know; the app does not say it.
- **Other groups and the stage** see neither text nor writer.
- **The teacher** sees text and writer only in "מה כתבו", marked "למורה בלבד".
- **Constraint for engineering:** any signed-in user can read `classNeedsGames`, so it must hold no student question. Group members can read `classTables`, so it may hold the text but not the writer. The writer belongs in a doc only the teacher can list, as for raw needs.

## 9. New labels
Seven languages each (`he, en, ar, de, es, fa, nl`). Student words go in `locales/needs`, teacher words in `needsTeacher`, planning words in `needsEditor` and `planning`. All Hebrew here needs a native read.
| Key | EN | HE |
|---|---|---|
| `needsEditor.step.questions` | Investigation questions | שאלות חקירה |
| `needsEditor.questions.title` | Talk about questions first? | רוצים לדבר קודם על שאלות? |
| `needsEditor.questions.lead` | In each round, every group chooses one question and everyone speaks about it. | בכל סבב כל קבוצה בוחרת שאלה אחת, וכל אחד מדבר עליה. |
| `needsEditor.questions.rounds` | How many rounds | כמה סבבים |
| `needsEditor.questions.rounds_none` | 0 rounds: the game skips this step | 0 סבבים: המשחק מדלג על השלב הזה |
| `needsEditor.questions.list` | Your questions | השאלות שלכם |
| `needsEditor.questions.own_help` | Off: groups choose only from your questions. | כבוי: הקבוצות בוחרות רק מהשאלות שלכם. |
| `needsEditor.questions.place` | When? | מתי? |
| `needsEditor.questions.place_needs` | Before the needs | לפני הצרכים |
| `needsEditor.questions.place_proposal` | After choosing needs, before the group proposal | אחרי בחירת הצרכים, לפני הצעת הקבוצה |
| `needsEditor.questions.too_few` | Questions: {{k}}, rounds: {{n}}. Add a question, or let students write. | שאלות: {{k}}, סבבים: {{n}}. הוסיפו שאלה, או תנו לתלמידים לכתוב. |
| `plan.gap.questions` | A question for every round | שאלה לכל סבב |
| `plan.steps.name.guiding` | Investigation questions | שאלות חקירה |
| `needsEditor.times.ask` | Time to choose a question | זמן לבחירת שאלה |
| `needsEditor.times.ask_help` | In every round. Also time to think. | בכל סבב. זה גם זמן לחשוב. |
| `needs.part.ask` | Choosing a question | בוחרים שאלה |
| `needs.questions.round` | Round {{n}} of {{max}} | סבב {{n}} מתוך {{max}} |
| `needs.questions.lead` | The first to tap chooses for the group | מי שלוחץ ראשון בוחר לקבוצה |
| `needs.questions.think` | This is your question. Think what you will say | זו השאלה שלכם. חשבו מה תגידו |
| `needs.questions.taken` | Someone else in the group already chose | מישהו אחר בקבוצה כבר בחר |
| `needs.questions.auto` | No question was chosen, so this is yours | לא נבחרה שאלה, אז זו השאלה שלכם |
| `needs.questions.solo` | You are alone in your group. Think how you would answer | אתם לבד בקבוצה. חשבו מה הייתם עונים |
| `needs.questions.refused` | Not sent: some of these words may hurt. Write the question in other words. | לא נשלח: יש כאן מילים שעלולות לפגוע. כתבו את השאלה במילים אחרות. |
| `needs.questions.replaced` | The teacher changed the question | המורה החליפ/ה את השאלה (?) |
| `needs.stage.choose_question` | Every group chooses one question | כל קבוצה בוחרת שאלה אחת |
| `needs.stage.group_questions` | What each group is talking about | על מה כל קבוצה מדברת |
| `needs.stage.choosing` | Choosing a question | בוחרים שאלה |
| `needs.stage.chose` | Chose | בחרו |
| `needs.status.questions` | {{k}} of {{n}} groups chose | {{k}} מתוך {{n}} קבוצות בחרו |
| `needs.bar.open_talk` | Go on to the speaking round | מעבר לסבב הדיבור |
| `needs.bar.next_question` | To the next question | לשאלה הבאה |
| `needs.peek.guiding.body` | Each group chooses a question, and each student has time to speak about it. | כל קבוצה בוחרת שאלה, ולכל תלמיד יש זמן לדבר עליה. |
| `needs.peek.back.guiding` | The rounds start again, and all the questions are free. | הסבבים מתחילים מחדש, וכל השאלות פנויות שוב. |
| `needs.sheet.hide_question` | Hide the question | הסתרת השאלה |
| `needs.texts.questions` | Questions the students wrote | שאלות שהתלמידים כתבו |

**Reused as they are:** `step.tableTalk`, `turn.instr_pick`, `turn.question_label`, `turn.questions_used`, `turn.answer_mine`, `turn.action_failed`, `question.teacher_list`, `question.add_own`, `question.add_placeholder`, `plan.add`, `plan.own_questions`, `needsEditor.optional`, `needs.write.send`, `needs.round.*`, `needs.review.look`.
`plan.own_questions_help` says "השולחנות", so this game needs its own help line (above).

## 10. Screen inventory
| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| Tab "שאלות חקירה" | editor, `?focus=questions` | Decide rounds and questions | 0 rounds: one control | as editor | "לא נשמר" + retry | as editor; archived: as today | "מוכן" |
| Choosing (A, A2) | `/m/:mid` | Choose a question | No teacher's questions: the open field | frame + "המשחק נטען" | §6 | No group: late path | B |
| Speaking (B–E) | `/m/:mid` | Speak or listen | Alone: `needs.questions.solo` | same | Clock still shows | No group: late path | next round or step |
| Stage | `/t/:mid` | Show choosing, then talking | No groups: "מחלקים לקבוצות" | "…" in numbers | Move refused: in the bar | existing | next step |

**Findability:** at most 8 rows in the teacher's order. Asked questions are left out, not greyed. No search.

## 11. For engineering
1. **Deploy order:** shared types, functions, then the app. The server throws on a step type it does not know. An older phone falls back to a title-only screen, and an older stage to the main question.
2. **Freeze the needs.** Phones may write their three needs until "הצעת הקבוצה" opens, but points are counted on leaving "בחירת צרכים". Placed between them, this step must freeze the needs when it opens, or late changes would be saved and never counted.
3. **Latecomers:** add the step to `AFTER_THE_PICK` in `LatePath.ts`; without it a latecomer in the later placement is not asked for three needs.
4. **Repeated part keys:** `round` appears several times in one step, so read the round number from the part's index, not its key.
5. **Refused questions:** `ClassLanguageFlagKindSchema` is a picklist without `question`. A new value can break strict parsing in deployed readers; check them first. `NeedsTexts` also filters by kind.
6. **Colours:** the times bar defines colours for steps 1 to 9 only.
7. **Permanent delete** must cover any new collection.

## 12. Open points (build with the default)
| # | Question | Default | If changed |
|---|---|---|---|
| Q1 | The step's name: "שאלות חקירה" or "שאלות לדיון"? | שאלות חקירה | Rename it in the old game too |
| Q2 | Most rounds | 3 | Stepper limit only |
| Q3 | May students write, when rounds are first turned on? | Yes (today's default) | A stored `false` for new plans |
| Q4 | Time to choose | 1:00 per round | One constant |
| Q5 | Start speaking early once all groups chose? | No: the clock decides, and she can press | A server move on the last choice |
| Q6 | Show a student's question on the stage? | No, only "שאלה משלנו" | Needs the teacher's approval first |
| Q7 | Can a mistaken tap be undone? | No | A "change" action until time ends |
| Q8 | Separate speaking time for this step? | No, one shared setting | One more control in "זמנים" |

## 13. Handoff to ux-ui-architect
**Fixed here:** the names; the tab and its place; the four controls and their order; one tap chooses, with no confirm; states A–F and their single action; what is never shown on the stage; one circle for the step; the three primary labels; the gap rule.
**Yours to decide:** how the long placement choice reads on a small screen; how the open field and the list share a phone with the keyboard up; how to prevent a scroll from choosing by mistake; how the question and the speaker share the screen without scrolling; how ten circles fit a phone-sized teacher screen; how long questions fit the group cards; how B shows that nothing needs pressing.
