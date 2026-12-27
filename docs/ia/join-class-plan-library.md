# Class: the games library — IA note

Trello rvVRFKLr: every teacher gets the game plans the admin made. Decided by Tal, 2026-12-27.

**Object.** The *games library* (ספריית המשחקים) is every game plan (תוכנית משחק) made by a system admin. It is not a new kind of plan and there is no "shared" mark: a plan is in it because of who made it. Archive a plan and it leaves the library.

| Where | What |
|---|---|
| Home `/t` | Under the teacher's own plans: up to 6 that can start now, then "כל הספרייה (n)" to planning. With no plan of the teacher's own, the library comes first. |
| Planning `/t/plans` | Under the teacher's own plans: all of them, unfinished ones too (these can only be copied) |
| Start page `/t/start/:planId` | The same page as for an own plan |

**Acts.** "מתחילים משחק" starts a game from the plan as it is now; the game belongs to the teacher. "יוצרים עותק" makes a plan of the teacher's own, with all its activities, and opens its editor. The AI cover picture is not copied.

**Rules.**
- Any teacher account that can start a game without a class reads the library (`classPlanLibrary`). Who made a plan is not sent.
- The plan documents stay their owner's alone (firestore.rules unchanged). `classStartLesson` accepts a plan of a system admin besides the caller's own.
- An admin does not see their own plans in the library; other admins' plans are there.
- A change by the admin reaches the library within a minute. Copies and games already started do not change.
- The admin cannot delete for good a plan another teacher has a game from (`others-lessons`); archiving works.
