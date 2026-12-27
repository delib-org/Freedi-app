# Class: starting a game from a game plan — IA spec

Status: built on `feat/class-start-game` (2026-12-27), after Tal chose the home mock-up. Not merged, not deployed.
Supersedes: `join-class-teacher-home.md` §18 (order of the home) and `join-class-game-planning.md` §4 decision 4, where they differ.

Tal: "The IA looks not clear enough for class for teachers"; what is unclear: "how to start a game with a game-plan".

## What a teacher meets today (worst first)

| # | What she sees | Why it is unclear |
|---|---|---|
| 1 | The home asks "איזה משחק משחקים היום?" and shows only games already played. | Her plans, the answer to the question, are behind one button. |
| 2 | "משחק עם כיתה" names a thing, not an act; a plan is called "משחק חדש" in planning and "תוכנית משחק חדשה" in the picker. | One act and one object with several names. |
| 3 | The class form opens in the middle of the home, over the running game and the old games. From planning she is moved to the other door. | No sense of being in a flow, or how much is left. |
| 4 | The picker lists an unfinished plan like a ready one. | She learns it cannot start only after choosing it. |
| 5 | A plan with several activities has no start button on its card. | Looks as if it cannot be played. |

## Proposed structure

```
/t                       משחקים: "מה משחקים היום?"
   ממשיכים מכאן          the running game, if there is one (its button is not gold)
   מתחילים משחק חדש      plan cards, the ready ones first; at most 6, then "כל התוכניות"
                         ready      -> [מתחילים משחק]          (gold: the only gold on the page)
                         unfinished -> [משלימים את התכנון]     (opens the first missing field)
                         [+ תוכנית משחק חדשה]
   משחקים אחרונים        one line each, not cards
   הכיתות שלי · ארכיון    unchanged
/t/start/:planId         NEW, a page of its own: תוכנית ✓ -> כיתה -> קוד לתלמידים
   which activity (only with two or more) · which class · how many students
   [ממשיכים: קוד לתלמידי ח׳1] -> /t/:mid
/t/plans                 the same [מתחילים משחק] on a ready plan opens the same page; back returns here
```

## Names (one per act)

| Act | Hebrew | Replaces |
|---|---|---|
| Start from a plan | מתחילים משחק | משחק עם כיתה |
| Create the game and show the code | ממשיכים: קוד לתלמידי {{class}} | פותחים את המשחק ל{{class}} |
| Start the clock, in the console | התחלת המשחק | unchanged |
| Make a plan | תוכנית משחק חדשה | "משחק חדש" in planning |
| The list of plans | תוכניות המשחק שלי | המשחקים שתכננתי |

Presses from the home to the code: 3 today, 2 proposed (when the suggested class is right). Old `/t?start=` links redirect to the new page. "משחק עם הכיתה" on a class page opens the home at "מתחילים משחק חדש" with that class kept.
