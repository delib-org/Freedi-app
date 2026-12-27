# Class: which version runs here, and refreshing it — IA note

Trello W3wIzFA8: students get stuck on old versions. Decided by Tal, 2026-12-27.

**Object.** A *version* (גרסה) is one release of the site. Its number is the date and time it was built, in Israel: `27.12.26-14:05`. The same number on two screens means the same release. Not "עדכון", not "בילד".

| Where | What |
|---|---|
| The code screen (`/`), the name screen (student) | The number, small, at the bottom |
| Every teacher screen with the footer | The number, small, under the share buttons |
| Every student screen but the face-down one; the teacher's home, planning and console | When a newer version is out: "יש גרסה חדשה" and the button "רענון", under the header |
| The needs game's teacher screen | The same line in the control bar, never on the stage |
| A teacher screen or a door whose code did not arrive | The whole screen: "יש גרסה חדשה" and "רענון"; with no newer version, "אין חיבור" and "נסו שוב" |
| The projector window | Nothing |

**Rules.**
- Nothing reloads by itself. The person presses, so nobody loses what they are typing.
- The app looks for a newer version when a student's entry ends (never during it), when it comes back to the front (once a minute at most) and every ten minutes.
- No network when the button is pressed: the screen stays, and the line says there is no connection.
- A refresh returns to the same step of the game (existing behaviour of `/m/:mid`).
- A phone that runs a release from before this one has no line; it still updates the old way.
