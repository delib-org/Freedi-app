# Class: the teacher's home, classes and the archive — IA spec

> The order of the home (§18) is replaced by `join-class-start-from-plan.md` (2026-12-27).

Status: implemented (branch feat/class-teacher-ux), 2026-12-16; home simplified 2026-12-17 (branch feat/class-teacher-home-simple), see §12, which wins over §4, §7 and §8 where they differ
Supersedes: join-class-lesson-plan.md §5 "Home /t, in order", §8 "Open now"; join-class-add-lesson.md "Placement on /t"; join-class-remove-lessons.md §3 labels (the word "הסרה"/"Remove" becomes "ארכיון"/"Archive"; behaviour unchanged)
Reads with: join-class-lesson-plan.md (objects), join-class-remove-lessons.md (§2 rules, §11 permanent delete), join-class-teacher-console.md

## Glossary: the word on the screen and the word in the code (2026-12-17, Tal's decision)

The screens and the code use different words for the same things. Code identifiers, routes and i18n keys were NOT renamed. **Code "game" is not the screen's "משחק".**

| On the screen (he / en) | What it is | In the code, keys and routes |
|---|---|---|
| כיתה / class | A school class: the same students all year. | `class`, `agoraClasses`, `classId`, `className` |
| תוכנית משחק / game plan (was מערך שיעור / lesson plan, see §17) | What the teacher prepares: a scenario. It exists, so it is a noun: "תוכניות המשחק". | `plan`, `classPlan`, `classPlans/{planId}`, keys `classPlan.*`, `teacher.new*` |
| תכנון משחק / game planning (§17) | The act and the screen of building or editing a plan ("תכנון המשחק" / "Plan the game"). Not an object. | `plan.title_*`, `teacher.row.plan`, route `/t/plan/...` |
| פעילות / activity | One dilemma with its questions, inside a lesson plan. Named on screen only when a plan has two or more. | **`game`**, `planGame`, `ClassGame`, `gameId`, keys `game.*`, `teacher.lesson.game_label` |
| משחק / game | One run of a plan (or of one activity) with a class: it has a date, a join code and a state. | **`lesson`**, `classLesson`, `ClassLessonEntry`, `mainId`, keys `teacher.lesson.*`, `lesson.*`, `console.*` |

Reading older sections of this spec and of join-class-lesson-plan.md: where they say "lesson" / "שיעור" for a run, the screen now says "משחק" / "game"; where they say "game" / "משחק" for a part of a plan, the screen now says "פעילות" / "activity". "מערך שיעור" / "lesson plan" is now "תוכנית משחק" / "game plan" (§17).

Tal: "the UX/UI of the teachers lesson and classes is horrible", "make sure it is easy to archive and delete lessons and classes".

## 0. What a first-time teacher met (audit, worst first)

Walked as a teacher with 4 plans, 8 lessons in 3 classes and 3 removed items, Hebrew, 375 and 1280 px. Screens: `before-*.png` in the review folder.

| # | What she saw | Why it was unclear | Cause |
|---|---|---|---|
| 1 | To see yesterday's lesson she had to know its plan, open it, and find the row by date. The home shows only lessons still running. | The most common return ("what did 9-2 do yesterday?") had no home. | missing state, depth |
| 2 | An ended lesson's only button was "פתיחה מחדש" (reopen). Looking at results meant reopening the lesson to students. | A button that changes the lesson stood where "look" should be. | wrong action on the subject |
| 3 | No place says which lessons a class had. The class was only inside the row text ("לדווח או לשתוק? עם ט׳2"); a lesson with no class showed just the game name, so two rows read the same. | Class is the teacher's main way of thinking ("my 9-2"), but it had no home. | missing object |
| 4 | "הסרה" was grey plain text, on some rows only, with no reason on the others. On plan cards it sat under game chips that looked like buttons but were not. | Could not tell what is pressable, nor why a lesson cannot be removed. | weak hierarchy, hidden rule |
| 5 | "הוסרו (3)" was a small grey line under a divider, looking like a footer. Inside, "מחיקה לצמיתות" sat right beside "החזרה", same size. | The undo list was hard to find; the dangerous action was one slip from the safe one. | hidden next step, equal choices |
| 6 | "הסרה" (remove) reads as "it is gone"; Studio calls the same idea of a class "archived". | Two words, and the one used here frightens. | two names for one thing |
| 7 | Two create buttons at the far ends of two section heads, one solid, one outlined; section heads were tiny labels under a huge title. | Where to start was not obvious; the page title "מערכי השיעור שלי" named only a third of the page. | weak hierarchy, wrong label |
| 8 | Plan cards said "משחקים: 2 · שיעורים: 4". | Numbers without meaning beside them. | unexplained number |
| 9 | Plan screen: four solid purple buttons, a native select "כל הכיתות" at the top, the game name repeated in every lesson row, the date first and the class last. | Many equal choices; the class, the thing that tells rows apart, came last. | too many equal choices |
| 10 | Console on a phone: the lesson name got half the bar because the code's width also set the width of "More"'s column; at 320 px a longer name broke into one or two letters a line ("ש."). | — | layout coupling |

## 1. Audiences
| Audience | Goal | Must never see |
|---|---|---|
| Teacher (Hebrew first, phone and laptop) | Get back to a lesson, start one, find what a class did, put old things away and bring them back | Which side a student chose; another teacher's plans |
| Co-teacher of a class | Same, for the lessons she can open | A delete button for what she did not create |
| Student | Unchanged | Any trace of the archive |

## 2. Object model (unchanged data; one new view of it)
plan 1-n game 1-n lesson; lesson n-1 class (`classLesson.classId`, or none). A **class** in Class is a Studio class (`agoraClasses/{classId}`: name, school, teachers, Agora class code, roster count, status active/archived) plus its class home statement `jcClass_{classId}` under which every lesson with that class lives, from every teacher of the class. Class never writes `agoraClasses`.

"Archived" for a lesson, game or plan is the existing removal flag (`statementSettings.lessonRemovedAt`, `removedAt`), written as before by `classSetLessonRemoved` and the plan/game writers. Only the word changes.

## 3. Labels — one word: ארכיון / Archive
Why "archive" and not "remove": it says the thing is kept and can come back; it is the word Gmail and Drive use for exactly this; and Studio already calls a closed class `archived`, so one word now covers lessons, games, plans and (later) classes across apps. "Delete permanently" stays the only word for what cannot be undone.

| Concept | EN | HE | i18n key | Retired |
|---|---|---|---|---|
| Home title | My lessons | השיעורים שלי | `teacher.home.title` (value) | "מערכי השיעור שלי" as the home's name |
| Recent lessons section | Recent lessons | שיעורים אחרונים | `teacher.home.recent` | `teacher.home.open_now` "פתוחים עכשיו" |
| Recent, empty | No lessons in the last week. | אין שיעורים מהשבוע האחרון. | `teacher.home.recent_empty` | `teacher.home.open_now_empty` |
| Classes section | Classes | כיתות | `teacher.home.classes` | — |
| Class card line | {{n}} lessons · last: {{when}} | שיעורים: {{n}} · אחרון: {{when}} | `teacher.class.summary` | — |
| Plans section | Lesson plans | מערכי שיעור | `classPlan.list_title` (kept) | — |
| Plan card line | Lessons: {{n}} · last: {{when}} / No lessons yet | שיעורים: {{n}} · אחרון: {{when}} / עוד לא היו שיעורים | `classPlan.summary`, `classPlan.summary_none` | `classPlan.counts` |
| Plan card games | Games: {{list}} | משחקים: {{list}} | `classPlan.games` | game chips |
| When | today / yesterday / {{date}} | היום / אתמול / {{date}} | `teacher.when.today`, `teacher.when.yesterday` | — |
| Open a lesson (any status) | Open | לשיעור | `teacher.row.open` (kept) | "פתיחה מחדש" on list rows (it stays in the console's ended banner) |
| Archive action | Archive | העברה לארכיון | `teacher.archive.action` | `teacher.row.remove` "הסרה" |
| Archive, aria | Archive: {{name}} | העברה לארכיון: {{name}} | `teacher.row.for` (kept) | — |
| Cannot archive yet | A lesson still open can't be archived. End it first. | שיעור שעדיין פתוח אי אפשר להעביר לארכיון. קודם מסיימים אותו. | `teacher.archive.running` | — |
| Done line | "{{name}}" was archived | „{{name}}” עבר לארכיון | `teacher.archive.done` | `teacher.row.removed_line` |
| Undo and restore (one word) | Restore | החזרה | `teacher.row.restore` (kept) | — |
| Archive section | Archive ({{n}}) | ארכיון ({{n}}) | `teacher.archive.title` | `teacher.home.removed` "הוסרו" |
| Archive help | Kept here with everything students wrote. Restore brings it back. | נשמר כאן עם כל מה שהתלמידים כתבו. "החזרה" מחזירה אותו לרשימות. | `teacher.archive.help` | — |
| Groups | Lesson plans / Games / Lessons | מערכי שיעור / משחקים / שיעורים | `teacher.archive.plans`, `_games`, `_lessons` | `teacher.home.removed_*` |
| Strips | This lesson plan is archived / This game is archived | מערך השיעור הזה בארכיון / המשחק הזה בארכיון | `classPlan.archived`, `game.archived` | `classPlan.removed`, `game.removed` |
| Class filter | All classes | כל הכיתות | `classPlan.filter_all` (kept) | — |
| Class screen, empty | No lessons with this class yet. | עוד לא היו שיעורים עם הכיתה הזאת. | `teacher.class.empty` | — |
| Class screen, lesson context | From: {{plan}} | מתוך: {{plan}} | `teacher.class.from` | — |

`teacher.delete.*` values that said "remove"/"הוסרו" now say "archive"/"ארכיון". All keys in all 7 locales.

Code-only names, accepted: `removedAt`, `lessonRemovedAt`, `classSetLessonRemoved`, `RemovalTarget`, `applyRemoval`, `ArchiveControl.ts`, `ArchiveSection.ts` follow the server's field names. `data-action="archive"` / `"restore"` / `"delete-for-good"` in the DOM.

## 4. Hierarchy (teacher)
```
0 /t                          השיעורים שלי
     [+ שיעור עם כיתה] [+ מערך שיעור חדש]   (one toolbar; picker / name form opens under it)
1    שיעורים אחרונים          rows → /t/:mid
1    כיתות                    cards → /t/classes/:classId
1    מערכי שיעור              cards → /t/plans/:planId
1    ארכיון (N)               disclosure (no route)
1 /t/classes/:classId         <class name>: its lessons, newest first → /t/:mid   NEW
1 /t/plans/:planId            plan: games, each with its lessons (unchanged place)
2   /t/plans/:planId/games/:gameId, /t/:mid ... (unchanged)
```
`/t/classes/__none` lists lessons held with no class.

## 5. Navigation
- Back paths: the class screen's bar has the house only (its parent is `/t`).
- A lesson row opens the console for every status. An ended lesson opens on its "the lesson has ended" banner with "פתיחה מחדש" there; nothing on a list changes a lesson's state.
- Rows and cards are one big link each (stretched link); the archive button sits above the link.

## 6. Task flows (taps, before → after)
| Task | Before | After |
|---|---|---|
| Open a new class | Studio only | Studio only (unchanged, out of Class) |
| Start a lesson from a plan | plan card → "+ שיעור עם כיתה" → class → יצירה (4) | same (4), or from the home toolbar (4–5) |
| Back to yesterday's lesson | plan card → find row → "פתיחה מחדש" (reopens it!) (2 + memory) | its row under "שיעורים אחרונים" (1) |
| Which lesson is which class | read every row's text | rows lead with the class; class card → class screen (1) |
| Archive a lesson / game / plan | "הסרה" text, present on some rows | archive button on every row and card (1), undo on the same spot (1) |
| Bring one back | find "הוסרו" → open → "החזרה" (2) | "ארכיון (N)" → "החזרה" (2) |
| Delete for good | "הוסרו" → "מחיקה לצמיתות" beside "החזרה" → confirm (3) | "ארכיון" → "מחיקה לצמיתות", set apart at the row's end → confirm (3) |
| Archive a class | not possible in Class | not built yet: needs server work (§11) |

A running (live past step 1, paused, open) lesson shows the archive button disabled; it explains on hover, focus or tap: `teacher.archive.running`.

## 7. Screen inventory
| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| Home | `/t` | get back to a lesson; start one | name form + 3 steps (unchanged) | skeleton | per row: `console.failed` + retry | `/login` | → console / plan |
| Class screen | `/t/classes/:classId` | see one class's lessons | `teacher.class.empty` | skeleton | — | a class with no lesson of hers reads as empty | — |
| Plan | `/t/plans/:planId` | the plan's games and their lessons | unchanged | unchanged | unchanged | not-your-lesson | — |
| Console bar | `/t/:mid` | where am I | — | — | — | — | — |

## 8. Findability
- Recent lessons: running ones first, then by last opened; last 7 days; at most 6.
- Classes: by last lesson; "No class" last.
- Plans: by last activity; name filter above 10 (unchanged).
- Archive: groups plans / games / lessons, newest first; name filter above 10 (unchanged).
- Plan screen class filter: one row of choice pills (was a native select), shown at 2+ classes.

## 9. Visual rules applied (Mulberry, ui-polish)
One solid primary per place (home toolbar: "+ שיעור עם כיתה"; a game card: "+ שיעור עם כיתה"). "לשיעור" on rows is a flat tinted pill. Archive is a 44 px icon button with a name and a popup. Information (counts, dates, games) has no fill. In the archive, "החזרה" is a tinted pill and "מחיקה לצמיתות" a danger text button at the far end of the row.

## 10. Open questions for Tal
1. Archive a whole class from Class (§11): yes, and who besides the class's teachers?
2. ~~Should the class screen also start a lesson with that class?~~ Done: "+ שיעור עם כיתה" on the class screen opens the home's picker (`/t?for=<classId>`) with the class chosen.
3. Recent lessons keep 7 days; enough?

## 11. Class archive and delete — what the server must do (not built)
Studio has `agoraTeacherClass({ action: 'archive', classId })` (class teachers only): sets `status: 'archived'`, lowers the school's `classCount`. There is **no restore**, so a Class button would be undoable only by a sys-admin. Leave the button out of Class until:

**A. `agoraTeacherClass` action `restore`** (same door, same checks: approved teacher, a teacher of the class):
- refuse when the school is not active; set `status: 'active'`, `lastUpdate`; raise `classCount` by one only when the class was archived (idempotent);
- nothing else changes: roster, Agora class code, teachers, `joinClassHomeId`, every lesson.
- While archived (existing behaviour): Agora join and new sessions refuse; Class leaves it out of "which class?" (`loadTeacherClasses`). Its lessons stay on every list and keep working (students with a lesson code still play). **Decision for Tal:** should archiving a class also archive its lessons in the teacher's lists? Proposed: no; the class card moves into "ארכיון" with its lessons reachable through it.
- Class reads `status` from `agoraClasses` (teacher may read her classes); the class card's archive button calls the callable; restore is in "ארכיון".

**B. Permanent delete of a class** (new callable, e.g. `classDeleteArchivedClass({ classId })`), only for an archived class:
- who: a teacher of the class who created it (`createdBy`), or the school's coordinator; co-teachers see no button;
- **Decided by Tal (2026-12-16):** allowed only when the class is already archived, and it deletes the class **together with all its lessons and the students' work**. No "delete the lessons first" step;
- one warning, the same dialog as a plan's permanent delete: «מחיקה לצמיתות של „<class>”? יימחקו גם <n> שיעורים וכל מה שהתלמידים כתבו בהם. אי אפשר לבטל.» with the count from the server (a dry-run read), a danger button «מחיקה לצמיתות» and «ביטול» focused first;
- refuse while any of its lessons is running (live past the entry step, paused or open), with the count (`has-running`), so no class is deleted under students' hands;
- mark first (`deletingAt` on the class and on every lesson), then delete every lesson of the class through the same per-lesson delete as `classDeleteRemoved` (statements, evaluations, subscriptions, tables, images; the same server-written-fields-only checks), then the class home `jcClass_{classId}` and its subscriptions, the class's Agora docs it owns (aggregate, roster entries, class code index), and the class doc last; lower `classCount` if still counted. Batched, repeatable: a stopped delete stays in "ארכיון" with only "מחיקה לצמיתות" and can be finished;
- never touched: plans and games (they belong to teachers), other classes, the school;
- the client shows the class's archive button only once restore (A) exists, and "מחיקה לצמיתות" only on an archived class card in "ארכיון", only to those the server allows;
- risks: co-teachers lose the class and its lessons; Agora history of the class is lost; a half-finished delete must stay listed with "delete" only, as lessons do.

## 12. Home made simpler: the lessons to continue come first (2026-12-17)

Tal, after a new teacher made a plan, started a lesson with no class and came back to `/t`: "she does not see where her lesson is... see what a complex screen! make it simpler, and show here the live lesson clearly."

### What she met (worst first)
| # | What she saw | Why it was unclear | Cause |
|---|---|---|---|
| 1 | Her one lesson was a row among three sections; the way back into it was a small tinted pill "לשיעור" (on a phone only a grey chevron). | The one thing she came for looked like the least important thing on the page. | weak hierarchy, hidden next step |
| 2 | The same lesson three times: a row under "שיעורים אחרונים", a card "בלי כיתה" under "כיתות", a card under "מערכי השיעור". | Three places, one thing; she could not tell which one is "the lesson". | repetition, too many equal choices |
| 3 | With the "which plan?" step open, "+ מערך שיעור חדש" stood both in the toolbar and inside the step. | Two identical buttons. | duplicate control |
| 4 | The row led with "בלי כיתה" in bold; the name she gave ("בריונות") came second, in grey. | The loudest words said what the lesson is not. | wrong order |
| 5 | The plan card repeated the plan's name as "משחקים: בריונות". | Words that add nothing. | noise |

### The questions on `/t`, in order
1. Where is the lesson I am in, or just made? 2. How do I start another? 3. Where is the rest (earlier lessons, classes, plans)?

### Hierarchy (replaces the `/t` block of §4)
```
0 /t   השיעורים שלי
1    ממשיכים מכאן            the current lessons, one large card each → /t/:mid     NEW; only when there is one
     [+ שיעור עם כיתה] [+ מערך שיעור חדש]   the toolbar; hidden while one of its forms is open
1    שיעורים אחרונים          the other lessons of the last week (ended) → /t/:mid   only when there is one
1    כיתות                    cards → /t/classes/:classId                            only when a lesson had a real class
1    מערכי השיעור             compact cards → /t/plans/:planId
1    ארכיון (N)
```

### Rules
- **Current lesson** (code: `isCurrent`, `currentLessons`): a lesson that is running (past its first step, paused, or open to students), whatever its age; or one not started yet that was made or opened in the last `RECENT_DAYS` (7). All of them are shown, none cut: running ones first, then not started, each most recently opened first.
- A current lesson is **not** repeated under "שיעורים אחרונים". That list holds what is left of the last week (in practice: ended lessons), at most `RECENT_MAX`, and the section is not drawn when empty (the line "אין שיעורים מהשבוע האחרון" is retired).
- "כיתות" is not drawn when the only group is "בלי כיתה": it would repeat the lessons above. `/t/classes/__none` stays reachable by its address and from the class filter of a plan.
- One primary per state: with a current lesson the solid button is "המשך לשיעור" on its card and "+ שיעור עם כיתה" is tinted; with none, "+ שיעור עם כיתה" is the solid one.
- The toolbar's two buttons hide together while the lesson picker or the plan name form is open, so no button stands twice. Leaving the page always closes the form (unchanged; checked).
- A lesson with no class leads with what it is (the lesson's or game's name); "בלי כיתה" follows as plain small text. A lesson with a class still leads with the class. Under a game on the plan screen, where the game is the heading, a no-class row still reads "בלי כיתה".
- Plan cards are the same size as class cards (the current lessons are the loudest thing on the page). "משחקים: ..." is shown only when it says something the plan's name does not: two games or more, or one game with another name.
- State is in words on every card (the status chip: "עוד לא התחיל", "שלב 4 מתוך 9", "בהפסקה · שלב 5", "פתוח לתלמידים"), with its mark; colour never alone.
- The pill on a lesson row ("לשיעור", "המשך לשיעור") is a link of its own to `/t/:mid`, not a picture of the row's link: the row's tools sit above the stretched link, so a press on a picture never reached it (Tal: "I am pressing המשך לשיעור and nothing happens"; the small "לשיעור" pill had the same fault). It is skipped by the keyboard and screen readers, which use the row's named link.
- Nothing changed in data or routes.

### Labels (added to §3)
| Concept | EN | HE | i18n key | Retired |
|---|---|---|---|---|
| Current lessons section | Continue from here | ממשיכים מכאן | `teacher.home.current` | — |
| Open a current lesson | Back to the lesson | המשך לשיעור | `teacher.row.continue` | — ("לשיעור" `teacher.row.open` stays on ordinary rows) |
| Recent, empty | — | — | — | `teacher.home.recent_empty` |

### Task flows
| Task | Before | After |
|---|---|---|
| Back to the lesson I just made or am teaching | find its row among three sections, press a small pill (1, after a search) | the first card on the page, solid "המשך לשיעור" (1) |
| Start another lesson | toolbar (unchanged) | toolbar, under the current lessons (unchanged taps) |
| An older lesson held with no class | "כיתות" → "בלי כיתה" (2) | its plan → the game's rows (2); or "כיתות" → "בלי כיתה" once she has a real class too |

### Open questions for Tal
1. A lesson made and never started stays on top for 7 days, then is found through its plan. Right length?
2. A lesson left "פתוח לתלמידים" stays on top until she ends it, however old. Keep, or drop it to "אחרונים" after a week?
3. Running lessons come before not-started ones (then newest first). Or strictly newest first?

## 13. Starting a lesson: the class is typed, the lesson names itself (2026-12-17)

Tal: "when a teacher starts a lesson she should enter the class name (like ט3) and by default she should have the last class that she worked with", and "the lesson name should be the lesson plan's name - the class's name and any other title the teacher added".

### What she met
| # | What she saw | Why it was unclear | Cause |
|---|---|---|---|
| 1 | A teacher with no school got "עוד לא שויכו אליכם כיתות. השיעור יישמר תחת השם שלכם." and no way to say which class. | Every lesson became "בלי כיתה"; rows could not be told apart; "כיתות" stayed empty. | missing object |
| 2 | One text field "שם השיעור" holding "<game> עם <class>", to edit by hand. | She had to keep the class inside a free text; change the class and her text was stale. | two facts in one field |

### Objects (one new view, no new collection)
- **Class** is now one of two things, shown the same way everywhere:
  - a **school class** (Studio's `agoraClasses/{classId}`), as before: `classLesson.classId` set, the lesson under `jcClass_{classId}`;
  - **a class of her own**: only a name. `classLesson.classId` is null, `classLesson.className` holds the name, the lesson sits under her teacher home `jcTeacher_{uid}` as "no class" lessons always did. Lessons whose names are the same after tidying (case, spaces, geresh and quote marks ignored: "ט3" = "ט׳3" = "ט'3") are one class. Its id in routes and filters is `own:<tidied name>` (`ownClassIdOf`), so `/t/classes/own:ט3` is its screen. Nothing is written for it but the lessons themselves; it is hers alone (a co-teacher needs a school class).
- **Lesson name** = `<plan name> - <class> - <extra title>` (parts that are empty are left out; when the game's name differs from the plan's, it follows the plan: `<plan> - <game> - <class>`). The server composes it (`composeLessonName`, shared-types) and stores it whole in `classLesson.lessonName`, so the console bar, the projector, the archive and Studio read one ready name and never add the class a second time. The extra title is also stored alone (`classLesson.extraTitle`, '' when none) so a row that already leads with the class shows "<game> · <extra>" and not the class twice.
- "בלי כיתה" stays for lessons made before this (and for old clients); the form no longer offers it.

### The form "+ שיעור עם כיתה" (home picker, plan screen, game screen), in order
1. **איזו כיתה?** one text field, required. Holds the class of her most recent lesson (or the class she came from, on a class screen). Empty with "למשל ט׳3" when she has none. Under it her classes (school classes, then her own, most recent first) as choice pills: a press fills the field. A typed name that matches a school class of hers is that class; any other name is a class of her own. Submitting with no name says "כתבו את שם הכיתה" and puts the cursor in the field.
2. **כותרת נוספת (לא חובה)**, e.g. "שיעור 2".
3. **שם השיעור:** the composed name, live, as plain text (information, not a field).
4. **כמה תלמידים בכיתה?** unchanged. Then יצירה / ביטול.

### Labels
| Concept | EN | HE | i18n key | Retired |
|---|---|---|---|---|
| Class field | Which class? | איזו כיתה? | `teacher.lesson.class_label` (kept) | — |
| Its placeholder | e.g. 9-3 | למשל ט׳3 | `teacher.lesson.class_placeholder` | — |
| Her classes (group name) | Your classes | הכיתות שלך | `teacher.lesson.class_yours` | — |
| No class typed | Write the class name | כתבו את שם הכיתה | `teacher.lesson.class_invalid` | — |
| Extra title | Extra title (optional) | כותרת נוספת (לא חובה) | `teacher.lesson.extra_label` | — |
| Its placeholder | e.g. Lesson 2 | למשל: שיעור 2 | `teacher.lesson.extra_placeholder` | — |
| Composed name | Lesson name | שם השיעור | `teacher.lesson.name_label` (kept, now a label of text) | `teacher.lesson.name_default`, `teacher.lesson.no_classes` |

### Task flows
| Task | Before | After |
|---|---|---|
| Start a lesson with the class of last time | pick a radio (school teachers) / not possible (others) | the class is already there: יצירה (1) |
| Start with a new class, no school | not possible | type "ט3", יצירה |
| See what ט3 did | — | home → "כיתות" → ט3 (2) |

### Server
`classStartLesson` takes two optional fields: `className` (used only when `classId` is null) and `extraTitle`. A request that still sends `lessonName` (an old client) keeps that name. No rule, index or collection change.

### Open questions for Tal
1. Required class: a teacher who only wants to try a game alone must still type something ("ניסיון"). Acceptable?
2. Two-game plans: the name carries the game too ("בריונות ברשת - צילום מסך בקבוצה - ח׳1"). Or the plan's name alone?
3. A class of her own cannot be renamed or shared with a co-teacher; for that she needs a school class in Studio. Should Class offer "turn into a school class" later?

## 14. Plan page: no repeated names, actions on each row, icons (2026-12-17)

Branch `feat/class-plan-page-actions`. Wins over §9 row 9 and join-class-lesson-plan.md §5 where they differ. The words below are the ones in use before Tal's naming decision; §15 holds the new words.

### What she met (worst first)

| # | What she saw | Why it was unclear | Cause |
|---|---|---|---|
| 1 | "בריונות" three times: page title, card title, inside the row. | The page looked like three things; it is one plan with one game. | two names for one thing, depth |
| 2 | To pause a class, or start it again, she had to open the console of that lesson. | The page that lists her lessons could not act on them. | action far from its subject |
| 3 | Two archive icons one above the other (plan, game) and a third on every row. | Which one archives what? | too many equal choices |
| 4 | Buttons were words only; the class and the date were bare text. | Nothing to recognise at a glance. | weak visual hierarchy |

### The questions on the plan page, in order

1. Which plan is this? (title, once)
2. What can I start? ("+ שיעור עם כיתה", then "הכנת המשחק")
3. Which lessons did I hold, with whom, and where do they stand? (rows: class, extra title, state, date)
4. What can I do to one of them now? (continue; pause or resume; start again; archive)

### Structure

```
/t/plans/:planId
  title (h1)                      [rename ✎] [archive]
  one game  -> folded: no game card, no game title
      [+ שיעור עם כיתה] [הכנת המשחק]
      (game's name, quiet, only when it differs from the plan's)
      class filter (2+ classes)
      lesson rows
  2+ games -> one card per game, as before
      game title (h2)             [archive]
      [+ שיעור עם כיתה] [הכנת המשחק]
      lesson rows
  [+ משחק חדש]
```

Rules:
- A plan with one game shows no game card. The game's archive button goes away with it (archiving the plan covers it).
- A row on this page never names the plan or the game. It leads with the class, then the extra title if the teacher typed one, then state and date. An old lesson with a free name of its own keeps that name.
- Row layout: `class · extra` / `state chip · date`, then the actions.

### Actions per lesson, by state

One primary action per row (the pill that opens the lesson). The others are icon buttons with a popup name; on a narrow row they fold behind one "עוד" button into a menu with icon and word.

| State | Primary | Also offered | Not offered |
|---|---|---|---|
| Not started (step 1) | לשיעור / המשך לשיעור | archive | pause, start again |
| Running (step 2+) | המשך לשיעור | pause, start again | archive (a running lesson cannot be archived) |
| Paused | המשך לשיעור | resume, start again | archive |
| Open to students after class | לשיעור | start again | pause, archive |
| Ended | לשיעור | start again, archive | pause |

- **Pause / resume**: `classSetLessonStatus` (`pause`, `resume`), the console's own callable. No confirm: it is undone by one press on the same spot.
- **Start again** ("התחלה מחדש"): the lesson returns to step 1 and is live. Everything the students wrote, rated and chose is kept (the console's "go back to a step" rule). A paused lesson is resumed first, an ended one reopened first (`classSetLessonStatus`), then the step is written the way the console writes it (`lessonPlan` + follow-me path). No new server code. Asks first.
- **Archive**: the existing removal (`classSetLessonRemoved`). On a lesson row it now asks first; the done line with "החזרה" stays as the undo.
- A failure shows under the row with "נסו שוב". Each change is announced in the page's live region.

### Icons

One set (`ConsoleIcon`, 24 grid line icons). Every icon-only button has a popup on hover and keyboard focus and a spoken name; icons beside a word are decoration.

| Where | Icon |
|---|---|
| + שיעור עם כיתה, + משחק חדש, + מערך שיעור | plus |
| הכנת המשחק | list with ticks |
| שינוי שם | pencil |
| ארכיון | box |
| השהיה / המשך | pause / play |
| התחלה מחדש | round arrow |
| המשך לשיעור (current lesson) | play |
| עוד | three dots |
| class name on a row or card | two people |
| date | calendar |
| state chips | the marks they already had (dot, bars, ring, tick) |

The same icons are on the home's rows, class cards and plan cards.

### Labels touched (keys; all 7 locales)

| Key | Hebrew | New? |
|---|---|---|
| `teacher.actions.more` | עוד פעולות | new |
| `teacher.actions.pause` | השהיה | new |
| `teacher.actions.resume` | המשך | new |
| `teacher.actions.restart` | התחלה מחדש | new |
| `teacher.actions.restart_title` | להתחיל את השיעור מחדש? | new |
| `teacher.actions.restart_body` | השיעור יחזור לשלב הראשון. מה שהתלמידים כתבו, דירגו ובחרו נשמר. | new |
| `teacher.actions.restart_yes` | להתחיל מחדש | new |
| `teacher.actions.archive_title` | להעביר את השיעור לארכיון? | new |
| `teacher.actions.archive_body` | אפשר להחזיר אותו מהארכיון בכל רגע. | new |
| `teacher.actions.paused_done` | השיעור הושהה: {{name}} | new |
| `teacher.actions.resumed_done` | השיעור ממשיך: {{name}} | new |
| `teacher.actions.restarted_done` | השיעור חזר להתחלה: {{name}} | new |
| `classPlan.single_game` | המשחק: {{name}} | new |
| `teacher.lesson.new`, `game.new`, `classPlan.new` | the "+" moved out of the text into the icon | changed |
| `teacher.row.plan`, `classPlan.rename`, `teacher.archive.action`, `teacher.row.open`, `teacher.row.continue` | unchanged words, now with an icon | unchanged |

### Open questions for Tal

1. "התחלה מחדש" keeps the students' work. Should there also be a way to wipe it? Today a clean start is a new lesson with the same class.
2. Archive on a lesson row now asks first. Plan and game archive still act at once with "החזרה". One rule for all three?
3. A lesson left open to students has no pause on the list (the console has it). Wanted here too?

### Review fixes (2026-12-17)

- "Start again" uses the console's own step move (`moveToStep` in `apps/join-class/src/lib/lessonStepMove.ts`). The step is written first and a paused or ended game is woken second, so a failure never leaves a live game at its old step. A game left open to students turns live with the move (intended).
- Focus: after an action changes a row's buttons, or the row moves to another list, focus goes to the row's first control. After archive it goes to the done line's "החזרה"; if the row left the screen, to the page heading.
- The settings screen's language label names what the screen prepares: "את הפעילות" for an activity (`plan.details.language`), "את המשחק" for one game (`plan.details.language_lesson`).

## 15. The names: כיתה, מערך שיעור, פעילות, משחק (2026-12-17)

Tal decided the words (see the glossary at the top). Only texts changed: all 7 locales, teacher and student side. No key, route, type or stored field was renamed.

### Rules

- A run with a class is a **משחק** everywhere: home, plan page, class page, console, projector, the student's phone, confirms, the archive.
- A part of a plan is a **פעילות**. It is named only where a plan has two or more (cards on the plan page, the picker's second question, the archive). A plan with one activity never shows the word except on "הכנת הפעילות" and "+ פעילות חדשה".
- No screen uses "משחק" for both. The look option that was called "משחקי" is now "צבעוני" (en: "Playful"), so "עיצוב המשחק" does not offer "משחקי".
- Texts that served both a run and an activity lost the noun ("מכינים...", "לא הצלחנו להכין. נסו שוב.").
- The home's title is "המשחקים שלי". It also lists classes and lesson plans; see the open question.

### Renamed strings (Hebrew; the other six locales carry the same meaning)

| Was | Now | Keys |
|---|---|---|
| השיעורים שלי | המשחקים שלי | `teacher.home.title` |
| שיעורים אחרונים | משחקים אחרונים | `teacher.home.recent` |
| המשך לשיעור / לשיעור | המשך למשחק / למשחק | `teacher.row.continue`, `teacher.row.open`, `plan.to_console` |
| שיעור עם כיתה | משחק עם כיתה | `teacher.lesson.new` |
| שם השיעור | שם המשחק | `teacher.lesson.name_label` |
| למשל: שיעור 2 | למשל: סבב 2 | `teacher.lesson.extra_placeholder` |
| שיעורים: n · אחרון | משחקים: n · אחרון | `teacher.summary.lessons`, `teacher.summary.none`, `teacher.class.empty` |
| משחק חדש | פעילות חדשה | `game.new` |
| שם המשחק (הדילמה) | שם הפעילות (הדילמה) | `game.title_label`, `teacher.copy.title_label` |
| הכנת המשחק | הכנת הפעילות | `teacher.row.plan`, `plan.title_game` |
| הכנת השיעור הזה | הכנת המשחק הזה | `plan.title_lesson` |
| איזה משחק? | איזו פעילות? | `teacher.lesson.game_label` |
| שאלות ממשחק אחר | שאלות מפעילות אחרת | `teacher.new.from_previous`, `_help`, `teacher.new.pick_lead`, `teacher.copy.not_yours` |
| משחקים: … (on a plan card) | פעילויות: … | `classPlan.games`, `classPlan.single_game`, `plan.lesson_game` |
| עוד אף כיתה לא שיחקה במשחק הזה | עוד לא היה משחק עם כיתה | `game.no_lessons` |
| ארכיון: משחקים / שיעורים | ארכיון: פעילויות / משחקים | `teacher.archive.games`, `teacher.archive.lessons`, `game.archived`, `teacher.archive.running` |
| מחיקה: השיעור / המשחק יימחק | המשחק יימחק / הפעילות תימחק | `teacher.delete.*` |
| סיום השיעור, השהיית השיעור, המשך השיעור, הגדרות השיעור, שלבי השיעור, עיצוב השיעור, שפת השיעור | the same with "המשחק" | `console.end*`, `console.pause`, `console.resume`, `console.settings*`, `console.rail_label`, `console.look.label`, `plan.details.language`, `console.held_*`, `console.more_label`, `console.join.title`, `console.challenge.*`, `console.register_ahead.*`, `console.act_for_held` |
| משחקי (look) | צבעוני | `console.look.game`, `console.look.help` |
| Student and projector: השיעור בהפסקה, השיעור הסתיים, השאלה של השיעור, לא מצאנו שיעור עם הקוד הזה, חזרה לשיעור | the same with "המשחק" | `lesson.*`, `opening.eyebrow`, `turn.pass_ask_confirm`, `projector.*`, `identity.replaced`, `summary.by_side_explain` |
| Front door: התחלת שיעור, איך נראה שיעור | התחלת משחק, איך נראה משחק | `front.start`, `front.how.title`, `login.tagline`, `access.pending_text` |
| 1. מערך שיעור · 2. משחקים ושאלות · 3. שיעור עם כיתה | 1. מערך שיעור · 2. שאלות · 3. משחק עם כיתה | `teacher.home.how` |

About 114 strings in each locale. English: lesson -> game, game -> activity, "lesson plan" kept. Spanish gains a fix on the way: "clase" meant both the lesson and the class; the run is now "juego".

### Open questions for Tal

1. Home title. "המשחקים שלי" names the first thing on the page; the page also holds classes and lesson plans. Alternatives: "הכיתות והמשחקים שלי", or no noun at all ("שלום, <name>").
2. A plan with one activity still says "הכנת הפעילות" and "+ פעילות חדשה". Should the single-activity button read "הכנת המשחק" / "הכנת השאלות" instead, so the word "פעילות" first appears when she adds a second one?
3. The extra-title example is now "סבב 2" (it was "שיעור 2"). Teachers may still think "שיעור 2"; the field is free text.
4. Lessons already made keep the name they were given; nothing stored was changed.

## 16. A school teacher opens, renames and archives her classes in Class (2026-12-17)

Tal: "The teacher and the admin should be able to initiate and edit and delete classes." This is the teacher's half; the admin's half is in Studio. Replaces §11 for the teacher (§11 said "not built").

### Decisions (Tal)

- Teachers manage classes in Class; no trip to Studio.
- "Delete" a class is **archive**: the class leaves the lists, its games and their results stay, and it can be restored.
- Only a teacher approved for a school opens classes. A teacher with no school keeps typing the class name when she starts a game (§13); she sees no "כיתה חדשה".

### Objects

A school class is Studio's `agoraClasses/{classId}` (`name`, `schoolId`, `status: active | archived`, `teacherMap`). Class reads the teacher's classes (`teacherMap.<uid> == true`) and her schools (`agoraSchools` with `teacherMap.<uid> == true`). All changes go through the callable `agoraTeacherClass`: `create`, `rename`, `archive`, and the new `restore`. A class of her own (a typed name, no `classId`) is not an object: it cannot be renamed or archived, and the page shows no such buttons for it.

### Where things live

```
/t  "כיתות"                       [+ כיתה חדשה]   (school teachers only)
      form: שם הכיתה (must) · בית ספר (only with 2+ schools)   [פתיחת כיתה] [ביטול]
      cards: every active school class (also one with no game yet), then classes of her own
/t/classes/:classId   title        [rename ✎] [archive]      (school class, active)
      archived: a strip "הכיתה הזאת בארכיון" + [החזרה]; no "+ משחק עם כיתה"
/t  "ארכיון (N)"  gains a fourth group "כיתות": name + [החזרה]
```

Rules:
- The section "כיתות" shows when she has a class with a game, or when she may open classes.
- A new class appears at once as a card with "עוד לא היו משחקים"; its page offers "+ משחק עם כיתה".
- Archive asks first: "להעביר את הכיתה לארכיון? המשחקים והתוצאות שלה נשמרים. אפשר להחזיר אותה מהארכיון." After it, the page stays, with the strip and "החזרה" (the undo).
- An archived class has no card on the home and is not offered when starting a game. Its games stay on "ממשיכים מכאן", "משחקים אחרונים" and their plan pages.
- There is no permanent delete of a class here.
- The grade exists on the server (`gradeLevel`); the form does not ask for it. The name ("ט3") already carries it.

### Labels (keys; all 7 locales)

| Key | Hebrew |
|---|---|
| `teacher.classes.new` | כיתה חדשה |
| `teacher.classes.name_label` | שם הכיתה |
| `teacher.classes.name_placeholder` | למשל: ט3 |
| `teacher.classes.school_label` | באיזה בית ספר? |
| `teacher.classes.create` | פתיחת כיתה |
| `teacher.classes.name_missing` | כותבים שם לכיתה |
| `teacher.classes.school_missing` | בוחרים בית ספר |
| `teacher.classes.failed` | לא הצלחנו לשמור. נסו שוב. |
| `teacher.classes.rename` | שינוי שם הכיתה |
| `teacher.classes.archive_title` | להעביר את הכיתה לארכיון? |
| `teacher.classes.archive_body` | המשחקים והתוצאות שלה נשמרים. אפשר להחזיר אותה מהארכיון בכל רגע. |
| `teacher.classes.archived` | הכיתה הזאת בארכיון |
| `teacher.classes.archived_done` | הכיתה עברה לארכיון: {{name}} |
| `teacher.classes.restored_done` | הכיתה חזרה מהארכיון: {{name}} |
| `teacher.classes.created_done` | הכיתה נפתחה: {{name}} |
| `teacher.classes.renamed_done` | שם הכיתה שונה: {{name}} |
| `teacher.archive.classes` | כיתות |

### Server

`agoraTeacherClass` gains `{ action: 'restore', classId }` (`restoreClass` in `functions/src/agora/classes.ts`): the class is active again and takes its seat in the school's class count; a second call changes nothing; refused while the school is archived. Deploy: `agoraTeacherClass`.

### Open questions for Tal

1. Co-teachers: the callable can add and remove them; the class page does not offer it yet.
2. Renaming a class does not rename it on games already played (each game keeps the class name it was started with). Should old games follow the new name?
3. The grade field: wanted in the form?

## 17. Game plan and game planning (2026-12-17, Tal's decision, task t3)

Tal: "Game (actively playing) and Game Plans/ing", then "when a teacher is planning it will be game planning, while there are game plans which were created". Texts only, all 7 locales. No key, route, type or stored field was renamed.

### Rules

- A plan that exists (lists, cards, pickers, archive, confirms, counts) is a **תוכנית משחק** (feminine; plural תוכניות משחק; with the article "תוכנית המשחק"). English "game plan(s)".
- Building or editing it is **תכנון משחק** / "תכנון המשחק" (en: "Plan the game"). It names the act and the screen, never the object.
- **פעילות** stays for one part of a multi-activity plan; **משחק** stays for a run with a class.

### Renamed strings (Hebrew)

| Was | Now | Keys |
|---|---|---|
| מערך שיעור חדש | תוכנית משחק חדשה | `teacher.new` |
| שם מערך השיעור | שם תוכנית המשחק | `teacher.new.title_label` |
| עוד אין מערכי שיעור. תנו שם לראשון: | עוד אין תוכניות משחק. תנו שם לראשונה: | `teacher.home.empty` |
| 1. מערך שיעור · 2. שאלות · 3. משחק עם כיתה… | 1. תוכנית משחק · 2. שאלות · 3. משחק עם כיתה… | `teacher.home.how` |
| אין מערך שיעור בשם הזה / מוצגים {{n}} מערכי שיעור | אין תוכנית משחק בשם הזה / מוצגות {{n}} תוכניות משחק | `teacher.home.filter_none`, `teacher.home.filter_count` |
| מערך השיעור / מערכי השיעור | תוכנית המשחק / תוכניות המשחק | `classPlan.parent`, `classPlan.list_title` |
| מאיזה מערך שיעור? | מאיזו תוכנית משחק? | `teacher.lesson.plan_label` |
| ארכיון: מערכי שיעור | ארכיון: תוכניות משחק | `teacher.archive.plans` |
| מערך השיעור הזה בארכיון | תוכנית המשחק הזאת בארכיון | `classPlan.archived` |
| מערך השיעור יימחק יחד עם כל הפעילויות שלו… | תוכנית המשחק תימחק יחד עם כל הפעילויות שלה… | `teacher.delete.body_plan` |
| …אפשר להכין מערכי שיעור ולהתחיל משחק בלי כיתה | …אפשר להכין תוכניות משחק ולהתחיל משחק בלי כיתה | `access.pending_text` |
| הכנת הפעילות | תכנון המשחק | `plan.title_game`, `teacher.row.plan` |
| הכנת המשחק הזה | תכנון המשחק הזה | `plan.title_lesson` |
| Studio: ליצור מערכי שיעור ולהתחיל איתה שיעורים | ליצור תוכניות משחק ולהתחיל איתה משחקים | the English sentence in `TeachThisClass.tsx` is its key; its text now says "game plans" and "games" |

## 18. The home in the approved boards' structure (2026-12-21)

The structure of `/t`, `/t/plans` and `/t/plans/:planId` is now the one in `join-class-game-planning.md` (section 4, the decision of 2026-12-21, and section 9, the list "As built"): games are only in "משחקים", and a plan's card opens its editor. It replaces the hierarchy of section 12 here. Kept from this spec: archive and permanent delete, the class filter, the class pages, the access request, and the actions per game of section 14, now folded behind "more" in the corner of a card.
