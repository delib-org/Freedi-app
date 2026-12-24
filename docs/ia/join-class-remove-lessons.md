# Class: Remove lessons, games and lesson plans — IA spec

Status: agreed (Tal, 2026-11-19) · Trello uTb5Z40z · amended 2026-12-16 (Trello c48VeDmc): §11 adds permanent delete
Amends: join-class-lesson-plan.md §2 ("no delete in this batch" → removable; from 2026-12-16 also deletable for good, from the removed list only, §11)

## 1. Audiences
| Audience | Goal | Must never see |
|---|---|---|
| Teacher | Clear old or unwanted plans, games, lessons from her lists; bring any back; and, from the removed list only, delete one for good | The word "delete" on Remove (Remove deletes nothing). "מחיקה לצמיתות" appears only in "הוסרו" (§11) |
| Student | Unchanged | Any trace of removal |

## 2. Object model
| Object | Removable when | Flag | Written by |
|---|---|---|---|
| Lesson plan `classPlans/{planId}` | always | `removedAt?: number` (ms) | owner, client |
| Game `classPlans/{planId}/games/{gameId}` | always | `removedAt?: number` | owner, client |
| Lesson (statement with `classLesson`, or a legacy lesson) | `status === 'ended'`, or not started (status live/absent AND `stepIndex === 0`). Never when live, paused or `open` | `statementSettings.lessonRemovedAt?: number` | server only — new callable `classSetLessonRemoved({ mainId, removed })` |

- Flag present = removed. Restore deletes the field. Nothing else changes.
- Removing a plan hides the plan and its games (games are NOT flagged individually). Its lessons are NOT flagged.
- Removing a game hides only that game. Its lessons stay on the plan screen as an action-less section via the existing orphan-section path in `gameSections` (lib/planTree.ts).
- A legacy lesson's plan row (`doc === null`, `planId` = lesson id) has no plan doc: removing it removes the lesson itself.
- Reopening a removed lesson clears its flag (server, in `classSetLessonStatus` 'reopen'). A running lesson is never removed.
- Removal is per item, shared by all co-teachers (Tal confirmed).

## 3. Labels (one name per concept)

> **Superseded 2026-12-16** by [join-class-teacher-home.md](join-class-teacher-home.md): the word is now "ארכיון" / "Archive" (button "העברה לארכיון", section "ארכיון (n)", done line "„…” עבר לארכיון"). "החזרה" and "מחיקה לצמיתות" are unchanged, and so is the behaviour. The archive button is an icon with a popup on every row and card; a lesson that is still running shows it waiting, with the reason on tap.
| Concept | EN | HE | i18n key | Code |
|---|---|---|---|---|
| Action | Remove | הסרה | NEW `teacher.row.remove` | `data-action="remove"` |
| Action a11y name | Remove: {{name}} | הסרה: {{name}} | `teacher.row.for` (exists) | — |
| Undo + restore (one word) | Restore | החזרה | NEW `teacher.row.restore` | `data-action="restore"` |
| Section | Removed ({{n}}) | הוסרו ({{n}}) | NEW `teacher.home.removed` | `.teacher-home__removed` |
| Done line | {{name}} was removed | {{name}} הוסר | NEW `teacher.row.removed_line` | — |
| Strip on removed plan screen | This lesson plan was removed | מערך השיעור הוסר | NEW `classPlan.removed` | — |
| Strip on removed game screen | This game was removed | המשחק הוסר | NEW `game.removed` | — |
| Group headings in Removed | Lesson plans / Games / Lessons | מערכי שיעור / משחקים / שיעורים | NEW `teacher.home.removed_plans`, `_games`, `_lessons` | — |
| Failure | reuse | — | `console.failed` + `console.retry` | — |

Add keys to all 7 locales (en, he, ar, de, es, fa, nl).
Forbidden for Remove: "מחיקה"/"Delete" (`plan.delete` is a real delete). The permanent delete of §11 is the one place the word is used, and it is never a synonym for Remove, "הסתרה"/"Hide" (= hide from students), "ביטול" as Undo (= Cancel), reusing `console.remove`/`console.restore` keys.

## 4. Hierarchy (Teacher)
```
0 /t  מערכי השיעור שלי
1   פתוחים עכשיו → lesson rows (Remove only on not-started rows)
1   מערכי השיעור → plan rows
1   הוסרו (N) — collapsed disclosure, shown only when N > 0
2     מערכי שיעור · משחקים · שיעורים → rows with החזרה
1   /t/plans/:planId plan screen: Remove beside "שינוי שם"
2     game section: Remove beside "תכנון השאלות"
2       lesson rows: Remove on ended and not-started rows
```

## 5. Navigation
- Removed has one home: an inline disclosure at the bottom of `/t`. No route of its own.
- A removed plan row in Removed links to its plan screen, which shows the `classPlan.removed` strip with החזרה; its lessons stay usable there (open, reopen). This is how ran lessons of a removed plan are reached (Tal confirmed — no new list).
- Removed game row shows "‹plan›" as context. Removed lesson row shows `teacher.lesson.row` plus "‹plan› · ‹game›".
- Deep links: `/t/plans/:planId` and the game route open with the removed strip; `/t/:mid` opens the console normally.
- Students: codes and links unchanged. An ended removed lesson still shows ended screen + results; a not-started removed lesson still waits.

## 6. Task flows
1. Remove ended lesson: plan screen → Remove on row → row becomes done line with החזרה until leaving the screen; Removed count goes up.
2. Remove game: plan screen → Remove on game section → done line with החזרה; ran lessons stay below as an action-less section.
3. Remove plan: plan screen → Remove → stays on screen, now with strip + החזרה. Back to `/t`: plan is gone from list.
4. Restore anything: `/t` → open הוסרו → החזרה on row → item returns; section disappears at N=0.
No confirm anywhere (HideControl principle: undoable).

## 7. Screen inventory delta
| Screen | Change |
|---|---|
| TeacherHome | New הוסרו section; Remove on not-started rows in פתוחים עכשיו; removed plans/games/lessons left out of lists and of `classPlan.counts` |
| PlanOverview | Remove on plan, each game section, removable lesson rows; removed strip; removed games left out |
| PlanScreen (game) | Removed strip only |
| LessonPicker | Leaves out removed plans and games |
| Student views | None |

Removed section states: empty → hidden; loading → home skeleton; error → row-level `console.failed` + Retry.

## 8. Findability
Removed rows: most recently removed first, inside fixed groups (plans, games, lessons). Above `PLAN_FILTER_FROM` rows, add the same name filter as home (`teacher.home.filter`).

## 9. Data and rules
- `ClassPlanSchema`, `ClassGameSchema`: add `removedAt: optional(number())`.
- `StatementSettings` (packages/shared-types): add `lessonRemovedAt: optional(number())` — number, not picklist (strict-parse trap).
- `firestore.rules`: add `'removedAt'` to both `hasOnly` lists in `isValidClassPlan()` / `isValidClassGame()`, plus `(!('removedAt' in d) || d.removedAt is number)`. Delete stays `false`.
- Lesson flag only via `classSetLessonRemoved`: caller must be the class's teacher (same check as `classSetLessonStatus`) and the lesson must be removable; refuse otherwise.
- Filter in `lib/planTree.ts` (`buildPlanRows`, `openNow`, `gameSections` input), not in subscriptions, so Removed reads the same library. `buildPlanRows` must not rebuild a removed plan as a `doc === null` row from its lessons.

## 10. Handoff to UX (implementer decides)
Icon/weight of Remove; look of done line and removed strip; disclosure open behaviour; `aria-live` announcement on remove/restore.

## 11. Permanent delete (2026-12-16, Trello c48VeDmc)
Tal decided: Remove stays the easy, undoable action; deleting for good exists too, but only for what is already removed.

**Where.** Remove is now also on every plan row of the `/t` list (`renderPlanRow`), the same control as on the plan screen (behaviour, wording and done line unchanged; an old lesson that stands for a plan only while it has ended or not started). "מחיקה לצמיתות" appears **only** in "הוסרו", on every row (plan, game, lesson), beside "החזרה".

| Concept | EN | HE | i18n key |
|---|---|---|---|
| Action | Delete permanently | מחיקה לצמיתות | `teacher.delete.action` |
| Confirm title | Delete "{{name}}" permanently? | למחוק לצמיתות את „{{name}}”? | `teacher.delete.title` |
| What goes | per kind | per kind | `teacher.delete.body_lesson` / `_plan` / `_game` |
| No undo | This cannot be undone. | אי אפשר לבטל את המחיקה. | `teacher.delete.irreversible` |
| Busy | Deleting… | מוחק… | `teacher.delete.busy` |
| Done (aria-live) | {{name}} was deleted | {{name}} נמחק | `teacher.delete.done` |
| Plan or game with lessons left | Lessons still in it: {{n}}. Remove and delete them first. | שיעורים שעדיין בו: {{n}}. יש להסיר ולמחוק אותם קודם. | `teacher.delete.blocked` |
| Server refusals | has lessons / running / not removed | | `teacher.delete.refused_has_lessons`, `_running`, `_not_removed` |
| Failure | reuse | | `console.failed` + `console.retry` |

**Flow.** Delete opens `ConfirmDialog` (a native dialog): title names the item, the body says exactly what goes, a bold line says it cannot be undone. Cancel has the focus. Confirming runs `classDeleteRemoved`; the row shows busy, then leaves the list and an aria-live line says it was deleted. A failure shows `console.failed` with "Try again" (the same call; a repeat is safe). A refusal the server meant (has lessons, running, not removed) is explained and has no retry.

**Rules.**
1. **Only what is already removed.** The server checks the flag itself (`removedAt`, `lessonRemovedAt`); the button only exists in "הוסרו".
2. **A plan or game is deleted only when no lessons still belong to it** (any lesson whose `classLesson.planId` / `gameId` names it, removed or not). Otherwise the server refuses (`has-lessons`) and the row says how many lessons come first. Lessons carry student work, and `planTree.ts` would rebuild the plan row from them. To make this doable, a removed lesson is listed in "הוסרו" **even when its plan is removed too**; its lessons that are not removed are reached from the removed plan's screen, as before.
3. **Deleting a plan also deletes its games, their intro blocks and every other subcollection.** Deleting a game deletes its subcollections. The plan or game document goes last.
4. **Who.** Plan or game: its owner. Lesson: only its creator, decided by `creatorId` alone (the rules protect it; the `creator` map, `lessonPlan` and `lessonRemovedAt` can be rewritten by any admin of a lesson, so they decide nothing). The lesson must also carry `classLesson` (written only by the server) and sit under a home: an old lesson, or a main-app question dressed as one, is refused (`not-deletable`) and shows no delete button; it can still be removed and restored. Co-teachers may remove and restore but see no delete button (`canDeleteForGood`); a call anyway answers `permission-denied`, which has its own message (`teacher.delete.refused_denied`; old lessons `teacher.delete.refused_old`). A lesson that is live past the first step, paused or open is never deleted (`isLessonRemovable`).
5. **Server only.** The callable `classDeleteRemoved` (`functions/src/classroom/fn_classDeleteRemoved.ts`, per-uid rate budget `classDeleteRemoved`). `firestore.rules` still refuse every client delete; the rules did not change.
6. **Mark first.** Before anything goes, one transaction checks every rule and sets `statementSettings.lessonDeletingAt` (plan and game: `deletingAt`). While it is set, `classSetLessonRemoved` (restore), `classSetLessonStatus` (reopen, resume), `classCloneLesson`, and `classStartLesson` from that plan or game refuse (`being-deleted`). The creator's retry passes with the mark set. The mark only adds refusals, so a client that clears or forges it gains nothing: every other check runs again.
7. **A plan is also refused while a lesson with its own id exists** (an old lesson is its own plan, `classPlans/{lessonId}`).
8. **Safe to repeat.** Every step tolerates documents that are already gone; the lesson's root statement is deleted last, so a delete that stopped half-way is found and finished by the same call. A repeat after it finished answers `deleted: true`.

**What deleting a lesson removes** (`functions/src/classroom/deleteRemoved/lessonFootprint.ts`): the lesson statement and every descendant (questions, intro paragraphs, proposals, replies; found by `parents` and by walking `parentId`); the ratings (`evaluations`) and votes (`votes`) on them, found by statement and by parent, so the ratings and replies of an answer that is already gone go too; who took part (`evaluationParticipants`), `answerNoticeState` and each statement's `statementHistory`; descendants are deleted deepest first by walked depth, and after the root a sweep removes what students wrote while the delete ran; the subscriptions to the lesson and to those statements, and waiting-room entries; its tables (`classTables`), sides and side lock, seat claims, registration seats, language flags and class codes; and the lesson's back reference on a connected Tables registration.

**What it leaves on purpose:** the class home (`jcClass_*`, `jcTeacher_*`) and its subscriptions; the class, the school, the plan and the game; the Tables event itself (only its pointer to this lesson is cleared); shared images and files; another lesson's documents; users' push tokens; the `statementDeletions` tombstones the existing delete trigger writes (they expire by TTL); the `liveDrafts` realtime entries (they expire by TTL).

**Unread numbers.** The class home's `descendantMessageCount` is read only by the main app's unread badges (it is never shown in Class). Deleting a lesson no longer lowers a home's count (`recordMessageDeleted` skips `jcClass_*` and `jcTeacher_*`), so a teacher's seen count can never sit above it and hide new messages. Other ancestors are unchanged.

**Old links.** A class code is deleted with the lesson, so a student who still holds it gets the normal "unknown code" screen. A student link `/m/:mid` shows "not a lesson". The teacher's old `/t/:mid` link shows the console's load-error line with the home chip.

## 12. Deleting a game at once, and a plan with its games (2026-12-19)

Tal asked to delete a game, and to force the delete of a game plan. Archive stays the easy, undoable action; section 11 stays for an activity of a plan. What changes, under the same name ("מחיקה לצמיתות", `teacher.delete.action`):

| Item | Where | What goes | Who |
|---|---|---|---|
| Game (a lesson) | Last in its row's actions / "…" menu, in danger ink; and in the archive | The game, as in section 11 | Its creator (`creatorId`) |
| Game plan | Beside its archive button (home card, plan screen); and in the archive | The plan, its activities, and every game played from it | The plan's owner |

**Rules (they replace 11.1, 11.2 and 11.7 for a call with `force`, which the app sends for games and plans).**
1. A game goes in any state: running, paused, open, ended, archived or not. The dialog adds that the game is not over and the students will be cut off.
2. An old game (no `classLesson`, top level) can be deleted too. The server asks that it is a lesson and that the actor is its `creatorId`. The rules already let a creator delete their own question, so nobody gains a power.
3. A plan takes its games. The dialog says how many. If another teacher made even one game from it, the server refuses before anything goes (`others-lessons`), and the teacher can still archive it.
4. One transaction checks, then marks: the game ends, is archived and gets `lessonDeletingAt`; the plan is archived and gets `deletingAt`, so no game starts from it. A delete that stopped half-way waits in the archive and is finished from there.
5. One confirmation, Cancel focused, "cannot be undone" in bold. No undo.
6. Without `force` the callable behaves as in section 11, so an app that is still open on an old version keeps working.

| Concept | HE | i18n key |
|---|---|---|
| The game is not over | המשחק עוד לא הסתיים. התלמידים ינותקו ממנו. | `teacher.delete.running` |
| Games that go with the plan | משחקים ששוחקו ממנה ויימחקו איתה… {{n}} | `teacher.delete.plan_lessons` |
| Another teacher's game | למורה אחר יש משחק מהתוכנית הזו… | `teacher.delete.refused_others` |
