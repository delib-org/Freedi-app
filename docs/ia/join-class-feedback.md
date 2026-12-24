# join-class: Feedback tab — IA spec

Status: built 2026-12-20 (not deployed)
Date: 2026-12-20
Supersedes: nothing. Reference feature: `apps/odyssey/src/components/FeedbackDock.tsx`. Types already exist in `packages/shared-types/src/models/appFeedback/appFeedback.ts`; this spec follows them.

Settled by Tal: for teachers and students; goes to tal.yaron@wizcol.com with the screen and every relevant detail; contact is optional (email and/or phone; a phone needs a first name); nothing about contact is remembered on the device; no screenshot.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Student (12-15, anonymous, often a shared phone) | Tell the makers something is broken or unclear, in a few words, and get back to the game | Another person's contact details; a field that looks required; anything that looks like it goes to the teacher or the class |
| Teacher (Google account) | Report a problem in the middle of a lesson without leaving the console | A form that covers the "next step" action; a lost draft |
| Class watching the projector | Nothing | The tab or the dialog, ever |
| Tal (reader of the email) | Know who wrote, from which screen and lesson step, and how to answer | n/a |

## 2. Object model
- **Feedback** (`AppFeedback`, collection `appFeedback`, server-only): message 2-4000 chars, optional contact (firstName, email, phone), context, server-read lesson facts. Lifecycle on the client: draft (memory only) → sending → sent | failed (draft kept). On the server: stored → emailed (or stored with `emailed: false`).
- **Context** (attached by the app): screen key (§7), route pattern, lesson id, the name the user goes by in the game, language, viewport, browser, app version. The server adds from Firestore: lesson title, class, step, status, role, table number, teacher name, and for a signed-in teacher the account name and email.
- One user : many feedbacks. One feedback : at most one lesson.
- Statement tree: a Feedback is **not** a Statement. It is about the product, not the deliberation, and it holds contact details no client may read. It only references the lesson's `statementId`.

## 3. Labels
All keys are new, in chunks of their own (`src/lib/locales/feedback/feedback-<lang>.ts`, typed by `lib/feedback/feedbackWords.ts`), loaded with the tab after the page is idle, not with the student entry bundle. Route segment: none (it is a dialog, the URL does not change). Code type: `AppFeedback`.

| Concept | EN | HE | i18n key |
|---|---|---|---|
| Tab (visible word and aria-label) | Write to us | כתבו לנו | `feedback.tab` |
| Tab when a draft is waiting | Write to us (a message you started) | כתבו לנו (יש הודעה שהתחלתם) | `feedback.tab_draft` |
| Dialog title | Write to us | כתבו לנו | `feedback.title` |
| Who gets it | This goes to the team that built the app | ההודעה מגיעה לצוות שבנה את האפליקציה | `feedback.to` |
| Message label | What would you like to tell us? | מה רציתם לספר לנו? | `feedback.message_label` |
| Message placeholder | Something not working? An idea? | משהו לא עובד? יש רעיון? | `feedback.message_placeholder` |
| What is attached (student, visitor) | We add by ourselves: the screen you are on, the game and step, your name in the game, and your device | נצרף לבד: המסך שאתם בו, המשחק והשלב, השם שלכם במשחק, והמכשיר | `feedback.attached` |
| What is attached (teacher) | We add by ourselves: the screen you are on, the game and step, your account, and your device | נצרף לבד: המסך שאתם בו, המשחק והשלב, החשבון שלכם, והמכשיר | `feedback.attached_teacher` |
| Contact group | Want an answer? (optional) | רוצים תשובה? (לא חובה) | `feedback.contact_legend` |
| Email | Email | אימייל | `feedback.email` |
| Phone | Phone | טלפון | `feedback.phone` |
| First name | First name | שם פרטי | `feedback.first_name` |
| Hint under phone | With a phone number, write a first name too | אם כתבתם טלפון, כתבו גם שם פרטי | `feedback.phone_hint` |
| Send | Send | שליחה | `feedback.send` |
| Sending | Sending… | שולחים… | `feedback.sending` |
| Close | Close | סגירה | `feedback.close` |
| Error: empty | Write a few words first | כתבו קודם כמה מילים | `feedback.err_empty` |
| Error: too long | The message is too long. Shorten it a little | ההודעה ארוכה מדי. קצרו אותה מעט | `feedback.err_long` |
| Error: email | Check the email address | בדקו את כתובת האימייל | `feedback.err_email` |
| Error: phone | Check the phone number | בדקו את מספר הטלפון | `feedback.err_phone` |
| Error: phone, no name | Add a first name, so we know who to ask for | הוסיפו שם פרטי, כדי שנדע את מי לבקש | `feedback.err_name` |
| Error: offline | No connection. Your message is still here. Try again in a moment | אין חיבור. ההודעה נשארה כאן. נסו שוב בעוד רגע | `feedback.err_offline` |
| Error: failed | The message was not sent. Try again | ההודעה לא נשלחה. נסו שוב | `feedback.err_generic` |
| Error: too many | Too many messages for now. Try again later | נשלחו יותר מדי הודעות. נסו שוב מאוחר יותר | `feedback.err_limit` |
| Sent | Thank you, the message was sent | תודה, ההודעה נשלחה | `feedback.sent_title` |
| Sent, contact given | We will write or call if we have a question | נכתוב או נתקשר אם תהיה לנו שאלה | `feedback.sent_contact` |
| Write another | Write another message | לכתוב הודעה נוספת | `feedback.sent_again` |

Vocabulary checks against `src/lib/locales`:
- **משוב is not used** (free today, but school-speak for "what the teacher says about your work"; a student may read it as a grade). The UI word is the action "כתבו לנו"; `feedback` stays the code and key name only.
- **תגובה / reply** belongs to replies on a proposal (`reply.*`). Never used here. The thing sent is "הודעה" (message).
- "הודעות" appears once for browser notifications (`reply.push_blocked`). Acceptable: different screen, and here the noun is always singular and inside the dialog.
- "שליחה", "סגירה", "אין חיבור … נסו שוב בעוד רגע", "נשלחו יותר מדי …" repeat the wording of `proposal.send`, `rate.close`, `lesson.code.offline`, `access.err_limit`. Plural imperative, as everywhere in Class.
- Synonyms to retire: none.

## 4. Hierarchy
Role: student, teacher, visitor (same for all)
0 Any screen of §7 except the projector
1   Tab "Write to us"
2     Dialog: form
2     Dialog: sent

## 5. Navigation model
- Global: the tab is the only entry. It is mounted once, outside the Mithril tree (like `AccessibilityWidget`), after the page is idle. No menu item, no route.
- Local: inside the dialog, order is title, who gets it, message, what is attached, contact group (email, phone, first name), send. The first-name field is always present, after phone, so the rule is visible before the error.
- Contextual: none. The dialog does not link anywhere.
- Back paths: Close button, Escape, a press outside, and the phone's Back button all close the dialog and return to the same screen in the same state; Back must not leave the lesson. Focus returns to the tab.
- A route change or a teacher's step change while the dialog is open does **not** close it and does not clear the draft. The screen key is captured when the dialog opens (that is the screen the user is writing about). The lesson step is read by the server at send time, so the email may show both when the class moved on meanwhile.
- Deep link: none.

### Placement rule
- The accessibility tab owns the inline-start edge (right in Hebrew), starts at 30% of the height, can be dragged, and moves off pressable content (`lib/a11yPlacement.ts`). The feedback tab takes the **inline-end edge** (left in Hebrew), so the two never stack and never trade places.
- It sits in the lower half but above the bottom zone. The bottom edge belongs to the screen's one action: the console's phone dock (`--console-dock-height`), `.plan__bar`, the student's send/vote buttons, the bottom sheets. The top edge belongs to `.student-notice` and the header. The tab uses the same "first clear spot" scan as the accessibility tab so it never covers something pressable.
- Its layer is below sheets, popups and dialogs (9000 and up) and below the accessibility panel; an open sheet covers it.
- Not shown at all:
  1. projector surface (`/t/:mid/screen`, `data-surface="projector"`): never mounted there, and removed when a tab navigates to it;
  2. while a text field outside the dialog has focus (a student writing an answer, a proposal, a reply, a name; a teacher editing a plan): the keyboard is up and the edge is needed;
  3. while any sheet, popup or dialog of the app is open (rating sheet, replies sheet, console sheets, QR presenter, confirm dialogs);
  4. while the whole edge is taken by things people press: no clear spot, no tab;
  5. in fullscreen and in print (table sheet, registration).
- On rating and voting screens the tab stays (a bug there is the one most worth hearing about) but rules 2-3 and the clear-spot scan keep it out of the way. It never opens by itself, never pulses, never shows a counter.

## 6. Task flows
Role: student or teacher, task: send a message (3 steps)
1. Any screen — press "Write to us". The dialog opens; focus goes to the message field. A teacher's account email is already in the email field and can be deleted. A student's fields are empty.
2. Dialog — write the message. Optional: email and/or phone (+ first name).
3. Dialog — press Send. Sent state; focus moves to the sent title. Close returns to the screen.

Role: any, task: come back to a draft (2 steps)
1. Close the dialog mid-sentence. The tab's name becomes `feedback.tab_draft`.
2. Press the tab: message and contact fields are as left. The draft lives in memory only and is gone on reload, on sign-out, and when the user changes (`identity.replaced`).

Role: student on a shared phone, task: next student writes (0 extra steps)
After Sent, message and contact are cleared at once. Contact fields have autocomplete off and are never written to storage, so the next student finds an empty form.

## 7. Screen inventory
The dialog:
| Screen | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|
| Dialog: form | Write and send one message | Send is enabled; pressing it with no text shows `err_empty` at the message field and focuses it | Dialog code still arriving: the tab shows busy, the dialog opens when ready; if the chunk fails, `err_offline` as a line by the tab | Field errors appear at their field, one at a time, focus on the first; offline is checked before sending (`err_offline`); server failure `err_generic`; throttle `err_limit`. The draft is always kept | Auth not ready or App Check refused: same as `err_generic` | Goes to Sent |
| Dialog: sending | Wait | n/a | Send shows `feedback.sending` and is disabled; fields are read-only; Close still works and the send continues | n/a | n/a | n/a |
| Dialog: sent | Confirm | n/a | n/a | n/a (stored but not emailed still counts as sent) | n/a | `sent_title`, `sent_contact` only if contact was given, "Write another message", Close |

Screen keys sent as `context.screen` (max 64 chars) and the name printed in the email. Names are fixed on the server from the key (not translated to the user's language):
| Route | Key | Name in the email (HE / EN) |
|---|---|---|
| `/` and unknown paths | `door` | דף הכניסה / Front door |
| `/login` | `login` | כניסת מורים / Teacher sign-in |
| `/c/:code` | `code` | כניסה עם קוד / Join by code |
| `/seat/:seatCode` | `seat` | קישור אישי לשולחן / Personal table link |
| `/m/:mid` loading or not a game | `student.loading` | תלמיד: טעינה, או קישור שלא מוביל למשחק |
| `/m/:mid` name form | `student.nameGate` | תלמיד: כתיבת שם / Student: name form |
| `/m/:mid` registered-name form | `student.registeredGate` | תלמיד: שם לפי הרישום / Student: registered name |
| `/m/:mid` seat moved | `student.seatMoved` | תלמיד: הדיון ממשיך במכשיר אחר / Student: seat moved |
| `/m/:mid` paused, ended | `student.paused`, `student.ended` | תלמיד: המשחק בהפסקה / המשחק הסתיים |
| `/m/:mid` step waiting | `student.waiting` | תלמיד: ממתינים למורה / Student: Waiting for the teacher |
| `/m/:mid` step opening | `student.opening` | תלמיד: פתיחה / Student: Opening |
| `/m/:mid` step side | `student.side` | תלמיד: בחירת צד / Student: Choose a side |
| `/m/:mid` step tables | `student.tables` | תלמיד: חלוקה לשולחנות / Student: Dividing into tables |
| `/m/:mid` step tableTalk | `student.tableTalk` | תלמיד: שאלות חקירה / Student: Investigation questions |
| `/m/:mid` step proposals | `student.proposals` | תלמיד: הצעות / Student: Proposals |
| `/m/:mid` step allProposals | `student.allProposals` | תלמיד: כל ההצעות / Student: All proposals |
| `/m/:mid` step vote | `student.vote` | תלמיד: הצבעה / Student: Vote |
| `/m/:mid` step summary | `student.summary` | תלמיד: סיכום / Student: Summary |
| `/t` | `teacher.home` | מורה: המשחקים שלי / Teacher: My games |
| `/teach/request` | `teacher.accessRequest` | מורה: בקשת גישה כמורה / Teacher: access request |
| `/t/plans/:planId` | `teacher.plan` | מורה: תוכנית המשחק / Teacher: game plan |
| `/t/plans/:planId/games/:gameId` | `teacher.planGame` | מורה: תכנון משחק בתוכנית / Teacher: a game inside a plan |
| `/t/classes/:classId` | `teacher.class` | מורה: המשחקים של הכיתה / Teacher: a class's games |
| `/t/:mid` | `teacher.console` | מורה: המשחק (לוח המורה) / Teacher: the game console |
| `/t/:mid/plan` | `teacher.gamePlan` | מורה: תכנון המשחק / Teacher: planning this game |
| `/t/:mid/registration` | `teacher.registration` | מורה: רישום / Teacher: registration |
| `/t/:mid/table/:n` | `teacher.table` | מורה: דף שולחן / Teacher: table sheet |
| `/t/:mid/screen` | `teacher.projector` | מקרן / Projector (no tab; listed so the key is reserved) |

Student step keys are `student.<LessonStepKey>`, so a new step gets a key without touching this table. The step names are the existing `step.*` strings. `context.path` is the **route pattern with ids filled in, except secrets**: `/seat/:seatCode` and `/c/:code` are sent as the pattern (a seat code is a personal key to a seat), and the query string is dropped.

## 8. Findability
No list in the UI. For the reader: the email subject starts with the app and screen name ("[Class] תלמיד: הצבעה · <first words>"), so the mailbox can be searched and sorted by screen and lesson.

## 9. Open questions and assumptions
1. **Open, needs Tal:** a student's name in the game (`screenUserName`) and the server-read lesson facts go with every message, also when the student left no contact details. The form says so ("your name in the game"). If the wish is that a student who gives no details stays nameless, the name must be dropped from the context and from `feedback.attached`.
2. Assumed: the teacher's account email is pre-filled in the email field (visible, deletable) and the account is attached by the server either way; `feedback.attached_teacher` says "your account".
3. Assumed: no promise of an answer. "We will write or call if we have a question" is the whole commitment.
4. Assumed: the email to Tal is written in Hebrew with the key beside the name; the user's own language is one line of the context.
5. Assumed: no category picker (bug / idea). One free text keeps it to three steps for a 13-year-old.
6. Hebrew to confirm with Tal: "רוצים תשובה? (לא חובה)" and "כדי שנדע את מי לבקש".
7. ar, de, es, fa, nl are translated from the EN column; ar and fa need the same plural-imperative, non-gendered form.

## 10. Handoff to UX
Fixed by this spec: the labels and keys of §3; one tab, one dialog, two states; field order; first name always visible after phone; inline-end edge; the five "not shown" rules; the tab below sheets and popups; draft in memory only; contact never stored on the device; no route; Back closes the dialog; screen keys of §7.
Yours to decide: the tab's look and size on each surface (night for students, mulberry for teachers) and whether it shows the word, an icon, or both (the accessible name is `feedback.tab` either way); its exact resting height; dialog form on a phone (sheet or centred) and with the keyboard open; how the draft mark on the tab looks; how busy, error and sent are shown; whether the "what is attached" line sits above or below the contact group; whether the tab may be dragged like the accessibility tab.
