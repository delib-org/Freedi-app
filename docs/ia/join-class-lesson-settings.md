# Class: the game settings screen, redesigned for the plain teacher — IA spec

Status: approved (Tal, 2026-11-30; built on feat/class-settings-redesign)
Date: 2026-11-30
Card: Trello YEHWEknI ("Remake the class settings page… suitable for a user with an IQ of 90")
Builds on: `join-class-lesson-plan.md` (objects, routes, back paths), `join-class-teacher-console.md` (one name per concept: השאלה לפתרון, השער, סבב, שאלות חקירה), `join-class-console-start.md`, `join-class-add-lesson.md`.
Screen: `/t/plans/:planId/games/:gameId` (and the same component on `/t/:mid/plan`), `src/views/teacher/PlanScreen.ts`.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Teacher (not technical, Hebrew, phone or laptop, often 5 minutes before class) | Get a game ready with as little typing as possible, then start a lesson with a class | Words like gate, threshold, slider, snapshot, "lesson" when she is editing a game; numbers like 0.40 |
| Students, projector | Not on this screen. They see the result (question, intro, sides, table questions, language, look) | — |

Assumption: the least expert reader is a teacher who has never seen the game run. Every label must make sense without having seen the console.

## 2. Today's screen: inventory
Order on screen today: back bar → title "תכנון השאלות" + game name + help → (removed strip) → (start-lesson form, when opened) → (warning: no question) → **פרטי השיעור** → **השאלה לפתרון** → **הקדמה** → **השאלות לשולחנות** → fixed bar.

Storage: on a game every field lives in `classPlans/{planId}/games/{gameId}.snapshot` (S below); on a lesson route it lives on the lesson statement or its children (L). Frequency: E essential, S sometimes, R rare.

| # | Control | HE today | EN today | What it does | Stored (S / L) | Freq |
|---|---|---|---|---|---|---|
| 1 | Page title + help | תכנון השאלות · "כאן מכינים את השיעור לפי סדר השלבים: פרטים, השאלה לפתרון, הקדמה ושאלות לשולחנות." | Plan the questions · "Prepare the lesson in the order it runs…" | Names the screen | — | — |
| 2 | Section | פרטי השיעור · "הגדרות כלליות של השיעור: שפה, שלב הצדדים וזמני הדיבור וההצעות." | Lesson details | Groups 3–9 | — | — |
| 3 | Select | שפת השיעור · "לא נעולה: כל תלמיד בוחר (מתחילים בעברית)" + 7 languages | Lesson language | Locks every student screen to one language | S `defaultLanguage`+`forceLanguage` / L same on main | R |
| 4 | Sub-heading + help | שלב הצדדים · "בשלב הזה כל תלמיד מסמן לאיזה צד הוא קרוב. כך אפשר לשבץ…" | The sides step | Explains 5–7 | — | — |
| 5 | Text | השאלה שהתלמידים עונים עליה בסרגל (placeholder: לאיזה צד אתם קרובים?) | The question students answer on the slider | Question on the side picker | S `settings.sideQuestion` / L `statementSettings.sideQuestion` | R |
| 6–7 | Text ×2 (legend צד א׳ / צד ב׳) | מה אומר הצד הראשון / השני · "לא חובה. משפט אחד שמתאר את הצד" | What the first / second side says | One line per side on the picker | S `sideClaims` / L `statementSettings.sideClaims` | S |
| 8 | Select | זמן לדבר (½–5 דקות, default 2) · "כמה זמן כל אחד מדבר כשהוא עונה או מציע" | Time to talk | Speaker timer at the tables | S `settings.speakSeconds` / L statementSettings | S |
| 9 | Select | סבבים בשלב ההצעות (1–3, default 1) · "בכל סבב כל אחד בשולחן מדבר פעם אחת" | Turns at Proposals | Talk rounds before writing | S `settings.proposalsTurns` | R |
| 10 | Select | כמה הצעות לכל אחד (אחת / ללא הגבלה) · "חזרה לאחת לא מוחקת כלום: הצעות שכבר נשלחו נשארות…" | Proposals per student | Cap per student | S `settings.proposalLimit` | R |
| 11 | Warning (top, when 12 empty) | עוד אין שאלה לפתרון · "…אפשר לשמור את השיעור עכשיו, אבל אי אפשר להתחיל אותו…" · [כתבו את השאלה] | There is no question to solve yet | Jumps to 12 | — | E |
| 12 | Text | השאלה לפתרון · "השאלה שכל הכיתה עובדת עליה בשיעור. התלמידים מציעים לה פתרונות ומצביעים עליהם." | The question to solve | The Proposals and Vote question; required to start | S `questions[classRole=challenge]` / L sub-question | E |
| 13 | Rich text + toolbar | הקדמה · "מכניסה את התלמידים לנושא…" · טקסט, מודגש, רשימה, רשימה ממוספרת, כך זה ייראה | Introduction | Shown at Opening | S `paragraphs` / L paragraph children | S |
| 14 | List, up to 5 | סרטונים · + סרטון · קישור, שם הסרטון, מחיקה, drag | Videos | Shown at Opening | S `introVideos` / L `statementSettings.introVideos` | R |
| 15 | List | השאלות לשולחנות · "כל שולחן בוחר שאלה אחת ומעמיק בה. הוסיפו בין 3 ל-8 שאלות לבחירה." · שאלה N, + שאלה, מחיקה, drag | Questions for the tables | Choices at the investigation step | S `questions[]` / L sub-questions | E |
| 16 | Text per question | מה מחפשים בשאלה N (לא חובה) · "שורה אחת שעוזרת לשולחן" | What to look for in question N | Hint under the question | S `questions[].hint` | S |
| 17 | Switch | התלמידים יכולים להוסיף שאלה משלהם (default on) | Students may add their own question | Tables may write their own | S `settings.allowOwnQuestions` | S |
| 18 | Bar | שמירה / שומרים... / נשמר · + שיעור עם כיתה (lesson route: לשיעור) | Save · + Lesson with a class | Flush; open the start form | — | E |
| 19 | Start form (inline, top) | שם השיעור · איזו כיתה? / בלי כיתה · כמה תלמידים בכיתה? (empty = 40) · יצירה / ביטול | Lesson name, Which class?, How many students… | Starts a lesson → console | lesson statement | E |
| 20 | Lesson route only | משחק: „…” · כיתה: … · השינויים כאן רק לשיעור הזה | — | Where this lesson came from | — | — |

Not on this screen today, only in the console's "הגדרות השיעור": the goal (השער), seats per table, class size, the look (משחקי / סולידי). `ProposalsWriteRow`, `ProposalsSpeakerRow` and `LessonLookSettings` are console pieces; this route does not render them.

### 2.1 Defects, most severe first
1. **Everything at one level.** 17 controls, all open, rare ones (language, turns, limit) first; the one required field is the 6th thing she meets. *Progressive disclosure.*
2. **Order is neither the lesson's order nor the teacher's.** "Details" first, then the question, then the intro, then table questions. *One scheme per level.*
3. **The screen calls a game a lesson.** "פרטי השיעור", "הגדרות כלליות של השיעור", the warning's "לשמור את השיעור". On a game no lesson exists yet. *One name per concept.*
4. **The title names a fraction of the page.** "תכנון השאלות" over language, sides and timers.
5. **Synonyms.** השאלות לשולחנות here vs שאלות חקירה (the console step) · הצד הראשון vs צד א׳ · "מה מחפשים" vs hint · "משחקי" (a look) vs משחק (the object).
6. **Jargon.** "בסרגל" (slider), "שלב הצדדים", "סבבים בשלב ההצעות" with no sense of what a round is; the limit's hint talks about reverting live, which means nothing before class.
7. **No word on what edits do to lessons.** A game edit never reaches a lesson already opened (`join-class-lesson-plan.md` §11.2). Nothing says so; this is how "I changed it and nothing happened" begins.
8. **Two save models.** Fields save on blur, selects on change, yet a "שמירה" button suggests nothing is saved until pressed.

## 3. Object model and one name per concept
Nothing here is a Statement on the game route: the game is a doc holding a snapshot, turned into a lesson statement by `classStartLesson` (`lessonFromSnapshot`). On the lesson route the same fields are the lesson's question statement (main), its sub-questions (`classRole: challenge | guiding`) and its paragraph children. No new objects.

| Concept | HE | EN | Code | Retire |
|---|---|---|---|---|
| Game | משחק | Game | `ClassGame` | "שיעור" on this screen |
| Lesson | שיעור | Lesson | lesson statement | — |
| Question to solve | השאלה לפתרון | The question to solve | `classRole: 'challenge'` | השאלה המרכזית, השאלה להצעות |
| Introduction | הקדמה | Introduction | `paragraphs`, `introVideos` | — |
| Side | צד א׳ / צד ב׳ | Side A / Side B | `sideClaims.a/b` | הצד הראשון / השני |
| What a side says | מה צד א׳ אומר | What Side A says | `sideClaims` | "claim" in UI |
| Investigation question | שאלת חקירה | Investigation question | `classRole: 'guiding'` | השאלות לשולחנות, "guiding" in UI |
| Tip | רמז | Tip | `hint` | "מה מחפשים" |
| Turn | סבב | Turn | `proposalsTurns` | — |
| Proposal | הצעה | Proposal | — | פתרון (as an object) |
| Look | מראה | Look | `lessonLook` | "עיצוב", "משחקי" as an option name |

## 4. The new structure
One page, four numbered parts in the order a teacher thinks: what is it about → who disagrees → how they talk → how it looks. Not a wizard: "change one thing" must stay one scroll away (open question 4). Each part shows its essentials; the rest sits in that part's own "עוד אפשרויות", closed, with a one-line summary of the current values so she never has to open it to know.

```
0 /t  מערכי השיעור שלי
1   /t/plans/:planId  מערך שיעור
2     /t/plans/:planId/games/:gameId  הכנת המשחק  (this screen)
        a  title (game name) · one help line · note: edits apply to new lessons
        b  index: 1 השאלה · 2 שני הצדדים · 3 השיחה בשולחנות · 4 שפה ומראה
        1  השאלה                 השאלה לפתרון [E]
                                 + הקדמה (closed when empty) → text, videos [S]
        2  שני הצדדים (לא חובה)   מה צד א׳ אומר · מה צד ב׳ אומר [S]
                                 עוד אפשרויות → the side question [R]
        3  השיחה בשולחנות         שאלות חקירה: list, + שאלה, רמז per question [E/S]
                                 התלמידים יכולים לכתוב שאלה משלהם [S]
                                 עוד אפשרויות → זמן לדבר, סבבים, הצעות לתלמיד [S/R]
        4  שפה ומראה (לא חובה)    closed by default; summary "עברית · צבעוני"
                                 → language [R], look [R]
        bar  נשמר ✓ · + שיעור עם כיתה
```

Placement rules:
- The "no question" warning shrinks to one line at the top with its button, and part 1 shows "חסר". It never pushes the page down by a card.
- Part 4 is entirely closed: both fields are rare for a Hebrew class. Language is the one exception to watch (Arabic classes); its summary line shows the current value, so a locked language is visible without opening.
- The start form (`ClassForm`) keeps its place under the header when opened from the bar.
- Lesson route (`/t/:mid/plan`): same four parts; the header shows `plan.lesson_from` and `plan.lesson_only` in place of the game note; the bar shows "לשיעור".

Moved or removed:
| Item | Where it goes |
|---|---|
| Section "פרטי השיעור" | Dissolved: language → part 4, sides → part 2, timers and limit → part 3 "עוד אפשרויות" |
| `plan.help`, `plan.details.help` | Replaced by one line (§5) |
| Look (משחקי / סולידי) | Added to part 4. Needs `lessonLook` in `ClassGameSettingsSchema` and in the snapshot-to-lesson copy (open question 2). The console keeps its own copy for this lesson |
| The goal, seats per table, class size | Stay in the console; class size also in the start form. They depend on the class, not the game |
| Save button | Becomes a save status that is also a button (UX decides how); words in §5 |

## 5. Labels (HE / EN, plain)
Rules: one idea per line; an example in every empty text field; no word that needs the console to make sense. Every key goes in all 7 locale files (he, en, ar, de, es, fa, nl). (?) = Hebrew for a native read.

| Key | HE | EN |
|---|---|---|
| NEW `plan.title_game` | הכנת המשחק | Prepare the game |
| NEW `plan.title_lesson` | הכנת השיעור הזה (?) | Prepare this lesson |
| `plan.help` (value) | רק השאלה חובה. את כל השאר אפשר לדלג. | Only the question is a must. You can skip the rest. |
| NEW `plan.game_note` | שינויים כאן יחולו על שיעורים חדשים. שיעור שכבר פתחתם לא ישתנה. | Changes here apply to new lessons. A lesson you already opened stays the same. |
| NEW `plan.part.question` | 1. השאלה | 1. The question |
| NEW `plan.part.sides` | 2. שני הצדדים | 2. The two sides |
| NEW `plan.part.talk` | 3. השיחה בשולחנות | 3. Talking at the tables |
| NEW `plan.part.look` | 4. שפה ומראה | 4. Language and look |
| NEW `plan.part.optional` / `plan.part.missing` | לא חובה / חסר | Optional / Missing |
| NEW `plan.more` | עוד אפשרויות | More options |
| `plan.challenge.title` | השאלה לפתרון (kept) | The question to solve (kept) |
| `plan.challenge.help` | הכיתה כותבת הצעות לשאלה הזאת, ובסוף מצביעה. | The class writes proposals for this question, then votes. |
| `plan.challenge.placeholder` | למשל: איך עוצרים חרם בכיתה? | e.g. How do we stop a boycott in class? |
| `plan.challenge.missing_title` | חסרה השאלה לפתרון | The question to solve is missing |
| `plan.challenge.missing` | בלי השאלה אי אפשר להתחיל שיעור. | Without it you cannot start a lesson. |
| `plan.challenge.missing_action` | כתיבת השאלה | Write the question |
| NEW `plan.intro.add` | + הקדמה: טקסט או סרטון | + Introduction: text or video |
| `plan.intro.help` | מה התלמידים רואים בהתחלה. | What students see first. |
| `plan.intro.text.placeholder` | כמה משפטים על הנושא | A few sentences about the topic |
| `plan.intro.video.invalid` | הקישור לא עובד. הדביקו קישור מ־YouTube. (?) | This link does not work. Paste a YouTube link. |
| `plan.sides.help` | בהתחלה כל תלמיד בוחר צד. כך בכל שולחן יושבים תלמידים משני הצדדים. | First each student picks a side. Then every table has both sides. |
| `plan.details.claim_a` / `_b` | מה צד א׳ אומר / מה צד ב׳ אומר | What Side A says / What Side B says |
| NEW `plan.details.claim_a.placeholder` / `_b` | למשל: צריך לספר למורה / למשל: עדיף לפתור בעצמנו | e.g. We should tell a teacher / e.g. We should sort it out ourselves |
| NEW `plan.sides.empty_note` | אם משאירים ריק, התלמידים רואים רק „צד א׳” ו„צד ב׳”. | Left empty, students just see "Side A" and "Side B". |
| `plan.details.side_question` | השאלה מעל הבחירה בצד | The question above the side choice |
| NEW `plan.details.side_question_help` | אם משאירים ריק: „לאיזה צד אתם קרובים?” | Left empty: "Which side are you closer to?" |
| `plan.tables.title` | שאלות חקירה | Investigation questions |
| `plan.tables.help` | כל שולחן בוחר שאלה אחת ומדבר עליה. כדאי לכתוב 3 עד 8. | Each table picks one question and talks about it. Write 3 to 8. |
| `plan.hint.label` | רמז לשולחן (לא חובה) | A tip for the table (optional) |
| `plan.hint.placeholder` | משפט קצר שעוזר להתחיל לדבר | A short line that helps them start |
| `plan.own_questions` | התלמידים יכולים לכתוב שאלה משלהם | Students can write their own question |
| `plan.own_questions_help` | כבוי: השולחנות בוחרים רק מהשאלות שלכם. | Off: tables choose only from your questions. |
| `plan.own_questions_none` | אין שאלות, והתלמידים לא יכולים לכתוב. הוסיפו שאלה או הדליקו את זה. | No questions, and students cannot write one. Add a question or turn this on. |
| NEW `plan.talk.summary` | {{time}} לכל דובר · {{turns}} · {{limit}} | {{time}} per speaker · {{turns}} · {{limit}} |
| `plan.speak_time` / `_help` | כמה זמן כל אחד מדבר / כשמגיע התור שלו בשולחן. | How long each person talks / When it is their turn at the table. |
| `plan.proposals_turns` / `_help` | כמה סבבים לפני שכותבים הצעה / בכל סבב כל אחד בשולחן מדבר פעם אחת. | How many turns before writing a proposal / In each turn everyone at the table talks once. |
| NEW `plan.proposal_limit` / `_help` | כמה הצעות כל תלמיד שולח / רוב הכיתות: אחת. | How many proposals each student sends / Most classes: one. |
| `console.proposal_limit_unlimited` | כמה שרוצים (?) | As many as they like |
| `plan.details.language` | באיזו שפה התלמידים רואים את המשחק | Which language students see |
| `plan.details.language.device` | כל תלמיד בוחר בעצמו | Each student chooses |
| NEW `plan.look` / `_help` | איך המסכים נראים / התלמידים והמקרן רואים את זה. | How the screens look / Students and the projector see this. |
| `console.look.game` / `.solid` | צבעוני, כמו משחק / רגוע ופשוט | Colourful, like a game / Calm and simple |
| `plan.save` / `plan.saved` | שמירה / הכול נשמר | Save / All saved |
| `plan.loading` / `plan.error.load` | טוענים את המשחק / לא הצלחנו לפתוח את המשחק. | Loading the game / Could not open the game. |
| `teacher.row.plan` | הכנת המשחק | Prepare the game |

Kept: `teacher.lesson.new` "+ שיעור עם כיתה", every `teacher.lesson.*` key of the start form (the 40 hint already reads well), `plan.add`, `plan.delete`, `plan.question.label`, video and toolbar keys, error and retry keys. Retired: `plan.details.title`, `plan.details.help`, `plan.sides.title`, `plan.details.claim.placeholder`, `plan.title`. The console's "תכנון השאלות" entry under "עוד" becomes `plan.title_lesson`.

## 6. Task flows
**Set up a new game in under a minute (3 taps + typing).**
1. Plan screen → "+ משחק חדש" → name → "יצירה" lands here, cursor in השאלה לפתרון (this is `join-class-add-lesson.md`'s flow; no change).
2. Type the question to solve. Enter moves to the first שאלת חקירה (today Enter only blurs).
3. Optional: type 2–3 investigation questions; Enter adds the next.
4. Bar → "+ שיעור עם כיתה" (tap 1) → pick a class (tap 2) → leave "כמה תלמידים" empty = 40 → "יצירה" (tap 3) → console.
Nothing else needs touching: every other field has a default (§7).

**Change one thing before class (2–3 taps + the change).**
1. Plan screen → "הכנת המשחק" (tap 1).
2. Use the index (tap 2) or scroll to the part. Its summary already shows the value, e.g. "2 דקות לכל דובר · סבב אחד · הצעה אחת".
3. Open "עוד אפשרויות" if it is there (tap 3), change it. It saves on change; the bar says "הכול נשמר".
4. Back.
If the lesson is already open, the game note says this change will not reach it; the way to change it for today is the console's "הגדרות השיעור", or the lesson's own screen ("עוד" → "הכנת השיעור הזה"). Same four parts, same labels.

## 7. Defaults (what skipping means)
| Field | When left alone |
|---|---|
| Question to solve | No default. The only field that blocks a start |
| Introduction | None; Opening shows the game name only (assumption: verify in `OpeningPanel`) |
| What each side says | No claim line; students see "צד א׳" / "צד ב׳" |
| Side question | "לאיזה צד אתם קרובים?" |
| Investigation questions | None; with the switch on (default) tables write their own |
| Own questions | On |
| Time to talk | 2 minutes |
| Turns before writing | 1 |
| Proposals per student | One |
| Language | Not locked: each student's device language |
| Look | Colourful (game) |
| Class size (start form) | 40 when empty |
| Lesson name (start form) | "{{game}} עם {{class}}" |

## 8. Screen states
| State | What shows |
|---|---|
| Loading | Skeleton of the header and four parts |
| Error | "לא הצלחנו לפתוח את המשחק." + נסו שוב |
| No permission | NotYourLesson (unchanged) |
| Empty game | All four parts; part 1 "חסר"; cursor in the question; the warning line |
| Saving / saved / save failed | Bar status; failed field keeps its inline "השמירה לא הצליחה. נסו שוב" |
| Removed game | The removed strip above part 1 (unchanged) |
| Done | "+ שיעור עם כיתה" → start form → console |

## 9. Wireframes (RTL, text only)
Phone:
```
| ⌂  ‹ בריונות ברשת                    |
| הכנת המשחק                            |
| לדווח או לשתוק?                        |
| רק השאלה חובה. את כל השאר אפשר לדלג.   |
| שינויים כאן יחולו על שיעורים חדשים…     |
| [1 השאלה] [2 הצדדים] [3 שיחה] [4 שפה]   |
| ! חסרה השאלה לפתרון   [כתיבת השאלה]    |
|-------------------------------------- |
| 1. השאלה                        חסר   |
| השאלה לפתרון                          |
| [ למשל: איך עוצרים חרם בכיתה?      ]  |
| + הקדמה: טקסט או סרטון                 |
|-------------------------------------- |
| 2. שני הצדדים                 לא חובה  |
| מה צד א׳ אומר  [ למשל: צריך לספר…  ]   |
| מה צד ב׳ אומר  [ למשל: עדיף לפתור… ]   |
| ▸ עוד אפשרויות                        |
|-------------------------------------- |
| 3. השיחה בשולחנות                      |
| שאלות חקירה                            |
| ⋮⋮ [ שאלה 1 ]  רמז לשולחן [   ] מחיקה  |
| + שאלה                                |
| [✓] התלמידים יכולים לכתוב שאלה משלהם   |
| ▸ עוד אפשרויות: 2 דקות · סבב אחד · אחת |
|-------------------------------------- |
| ▸ 4. שפה ומראה: כל תלמיד בוחר · צבעוני |
|====================================== |
| [ + שיעור עם כיתה ]        הכול נשמר ✓ |
```
Laptop (index pinned at the reading start, content one column):
```
+---------------------------------------------------------------+
| ⌂  ‹ בריונות ברשת                                              |
|                       הכנת המשחק · לדווח או לשתוק?              |
+-------------------------------------------+-------------------+
|  1. השאלה                            חסר  |  1 השאלה      חסר  |
|  השאלה לפתרון [_______________________]   |  2 שני הצדדים      |
|  + הקדמה: טקסט או סרטון                    |  3 השיחה בשולחנות  |
|  2. שני הצדדים                    לא חובה  |  4 שפה ומראה       |
|  צד א׳ [__________]   צד ב׳ [__________]  |                   |
|  3. השיחה בשולחנות … (as phone)            |  הכול נשמר ✓       |
|  ▸ 4. שפה ומראה: כל תלמיד בוחר · צבעוני     | [+ שיעור עם כיתה]  |
+-------------------------------------------+-------------------+
```

## 10. Findability
Investigation questions: 3–8 by design, in the teacher's order (drag or arrows). Videos: up to 5. No list outgrows a phone screen; the four-part index is the page's only finding aid.

## 11. Open questions for Tal
1. **Screen name.** "הכנת המשחק" (and "הכנת השיעור הזה" on a lesson) in place of "תכנון השאלות", including the button on the plan screen and the console's "עוד". Default: yes.
2. **The look on this screen.** Adding "איך המסכים נראים" needs one small data change (the game carries `lessonLook` and passes it to new lessons). Default: yes; otherwise part 4 holds the language only.
3. **"שאלות חקירה" stays the name** of the table questions (it is the step name on the console, the projector and the students' screens). A plainer name, e.g. "שאלות לשיחה", would rename that step everywhere. Default: keep, with the plain help line.
4. **One page with four parts, not a wizard** with "הבא" buttons. A wizard is clearer the first time and slower every time after. Default: one page.
5. **The save button.** Everything already saves by itself; keep a button that says "הכול נשמר" (reassurance), or show only the status line. Default: keep the button.

## 12. Handoff to UX
Fixed here: the four parts, their order and contents; what is open and what is behind "עוד אפשרויות"; the summary line on each closed group; the game note; the labels in §5; the defaults; the index; the same structure on the lesson route.
Yours: how parts and "חסר / לא חובה" look; whether the index is chips, a side list or both; whether the bar sticks; how the inline start form appears; how "הכול נשמר" reads beside "+ שיעור עם כיתה"; reorder affordance on phone.

## The side question, also during the game (2026-12-19)
Tal asked to write the question of "בחירת צד" from the teacher panel, and to show it as the title.
- One field, three places to see it: `sideQuestion` on the game. Empty = the usual question (`side.title`).
- **Planning**: first field of "2. שני הצדדים", in the open (it was behind "more options").
- **Teacher panel, at "בחירת צד"**: the question is the title above the class; "כתיבת שאלה" (or "שינוי השאלה") turns it into a field in place, Enter saves, Escape leaves. Changing it during a game changes that game only, never the plan. Votes for a side stay.
- **Students**: the title of the screen (the same big question heading as at the tables). **Projector**: the title, as before.

| Key | HE | EN |
|---|---|---|
| `console.side_question.write` | כתיבת שאלה | Write a question |
| `console.side_question.change` | שינוי השאלה | Change the question |
| `console.side_question.save` | שמירה | Save |
