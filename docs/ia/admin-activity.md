# Admin: Activity — IA spec

Status: built 2026-12-31. Differences: a class home is the kind "Class", Studio processes appear under their top statement, a Table registration has no Open link, and the Dashboard chart keeps raw app tags with a caption (section 9, item 2).
Update 2026-12-31 (wins over the text below):
- Flow does write statements (its top carries `deliberationConfig`), so it is measured like the rest. Timer and QR are counted by openings (`countAppOpen`: app, hour, number); "Not measured" shows only until the first opening is counted.
- Class's needs game (needs, picks, group proposals, ratings, own questions) lives outside `statements` and is counted as Class.
- Join does not label what it makes. A question without a label made since April 2026 (when Main had begun labelling) is Join's. Joining a solution counts too, but only the last seven days of joinings are kept.
- New column **Written** (text; the rest of Contributions is ratings, votes, choices, signatures). Contributions shows its share of all contributions. A Space says how much came **From each app**; with an app chosen, its numbers are of that app only.
- Statements and the daily Dashboard chart take the app from the same rule (`appOfStatement` in shared-types), not from `sourceApp` alone.

Date: 2026-12-31
Supersedes: none (first IA spec for `apps/admin`)

Owner's request: "admin.wizcol.com do not follow all apps, also, I want to know which apps were active, and which groups were active".

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| System admin (only audience; English, read-only) | See at a glance which apps and which spaces were used in a recent period | Names or ids of participants; a "quiet" verdict for an app that cannot be measured |

## 2. Object model
- **Period**: the window all numbers refer to. One of 24 hours / 7 days / 30 days. Exactly one is chosen; default 7 days.
- **App**: one WizCol product. Has a **status** per period: Active (1+ contributions), Quiet (measured, 0 contributions), Not measured (writes nothing to the database).
  - Measured (9): Main, Mass Consensus, Sign, Join, Class, Agora, Odyssey, Tables, Studio.
  - Not measured (3): Flow, Timer, QR. Chat is retired and is not listed.
- **Space**: the top-level container people worked in. One Space has 1..n Apps (a group can hold a survey and a document); one App has 0..n Spaces in the period. A Space has a **kind**:
  Group, Question, Document, Lesson (Class), Game (Agora session), Voyage (Odyssey journey), Table registration, Process (Studio).
- **Contribution**: one thing a person wrote, rated, voted or signed. Belongs to one App and one Space.
- **People**: count of distinct persons with 1+ contributions. A count only, never a list.
- **Report**: one answer of the callable for one Period: all Apps, the Spaces list, `generatedAt`, `isPartial`.

Mapping onto the Statement tree: a Space is the statement where `statementId == topParentId` (kinds Group, Question, Document, Lesson), or the root record of a non-statement collection (`agoraSessions` Game, `odysseyJourneys` Voyage, `tableAssignments` Table registration, `studioProcesses` Process). App of a statement = `toolOfStatement()`, overridden by `sourceApp` for agora/odyssey. A contribution is attributed to its own statement's app, and rolled up to the Space by `topParentId`. This is the user's view, not Firestore's: four collections and one tree are shown as one list.

## 3. Labels
English-only app, no i18n files: HE label and i18n key are n/a for every row.
| Concept | EN label | Route / param | Code type | Synonyms to retire |
|---|---|---|---|---|
| The screen | Activity | `/activity` | `ActivityReport` | "Usage", "Stats" |
| Window | Period: "Last 24 hours", "Last 7 days", "Last 30 days" | `?period=24h\|7d\|30d` | `ActivityPeriod` | "Window", "Range" (Dashboard's "periodMode" stays its own thing) |
| Product | App | `?app=<id>` | `ActivityAppId` | "Tool", "Source", "sourceApp" in UI text |
| App names | Main, Mass Consensus, Sign, Join, Class, Agora, Odyssey, Tables, Studio, Flow, Timer, QR | ids: main, massConsensus, sign, join, class, agora, odyssey, tables, studio, flow, timer, qr | — | "Freedi" for Main (registry `appName`), "MC", "Unknown" |
| App status | Active / Quiet / Not measured | — | `ActivityAppStatus` | "Inactive", "No data", "0" for not measured |
| Top-level container | Space | — | `ActivitySpace` | "Group" as the general word (Group is one kind), "Discussion" (Dashboard chart "New Discussions"), "Top-level statement" |
| Space kind | Kind: Group, Question, Document, Lesson, Game, Voyage, Table registration, Process | — | `ActivitySpaceKind` | "Type" (already means StatementType in Statements) |
| Distinct persons | People | — | `peopleCount` | "Users" (means accounts on the Users screen), "Participants" |
| Written/rated/voted/signed | Contributions | — | `contributionCount` | "Actions", "Events", "Statements" |
| Most recent contribution | Last active | — | `lastActiveAt` (ms) | "Last update", "Updated" |
| Incomplete read | "At least" (prefix on numbers) + note "Partial count" | — | `isPartial` | "Approx.", "~" |

## 4. Hierarchy
Role: System admin
0 Dashboard (home)
1   Activity            <- new, second in the sidebar
2     Apps (section)
2     Spaces (section)
3       Space opened in its own app (new tab, leaves admin)
1   Statements
1   Users
1   Admins
1   Research

Sidebar order: Dashboard, Activity, Statements, Users, Admins, Research. Activity sits next to Dashboard because both are overviews; the rest are record lists. Depth inside admin is 1.

## 5. Navigation model
- Global: sidebar item "Activity" at `/activity`.
- Local: the Period control at the top of the screen governs both sections. Apps section comes first, Spaces second (whole before parts).
- Contextual:
  - Selecting an App row filters the Spaces section to that app and moves the reader to it. One app at a time. The filter is shown by name above the Spaces list with a "Show all apps" control. Selecting the same app again, or "Show all apps", clears it.
  - A Quiet app can be selected; Spaces then shows its empty state. A Not measured app cannot be selected.
  - Each Space row has one "Open" link to the space in its own app (new tab). A space active in several apps opens in the app with the most contributions.
- Back paths: sidebar to anywhere; browser back restores the previous period/app because both live in the URL.
- URL: `/activity?period=7d&app=sign`. Both optional. Unknown values fall back to `7d` and no filter.
- Refresh: a "Refresh" control re-asks the callable. The screen always shows "Updated <time>" from `generatedAt`, because results may be cached for some minutes.

## 6. Task flows
Task: which apps were active this week (2 steps)
1. Any screen — sidebar "Activity".
2. Activity — read the Apps section (default 7 days).

Task: which spaces were active in one app (3 steps)
1. Sidebar "Activity".
2. Apps section — select the app.
3. Spaces section — read the filtered list.

Task: look inside an active space (3 steps)
1. Sidebar "Activity".
2. Spaces section — find the row (most recent first).
3. "Open" — the space opens in its app.

## 7. Screen inventory
One screen: Activity, `/activity`. Single job: show which apps and spaces had contributions in the chosen period.

Apps section — always 12 rows, never empty. Columns in order: App, Status, Last active, People, Contributions, Spaces (number of active spaces).
- Row order: Active apps by Last active, newest first; then Quiet apps A-Z; then Not measured apps A-Z, set apart under their own caption.
- Quiet row: Status "Quiet", Last active "None in this period", People 0, Contributions 0, Spaces 0.
- Not measured row: Status "Not measured"; every number cell is a dash, never 0. One caption for the three: "These apps save nothing to the database, so their use cannot be counted."
- Totals line: Contributions total and Spaces total only. No People total: a person active in two apps is counted in each, so the column does not add up. Say so beside the column name.

Spaces section — columns in order: Space (its title), Kind, App(s), People, Contributions, Last active, Open.
- Default order: Last active, newest first.

Fixed explanatory line under the screen title: "Counts what people wrote, rated, voted or signed. Opening a page without acting leaves no trace."

| State | Apps section | Spaces section |
|---|---|---|
| Loading (first) | 12 app names shown, numbers pending | "Loading" placeholder |
| Loading (period change / refresh) | previous numbers stay, marked as updating | same |
| Empty: nothing in period | 9 Quiet + 3 Not measured | "No space had contributions in the <period>." + offer the next longer period |
| Empty: app filter has no spaces | unchanged | "<App> had no contributions in the <period>." + "Show all apps" |
| Partial (`isPartial`) | note at top: "Partial count: there was more activity than one report can read. Numbers are a minimum." Numbers prefixed "At least"; statuses stay (Active is certain, Quiet becomes "Quiet (so far)") | same note; list may be missing older spaces |
| Error | "Could not load activity." + "Try again"; last good report, if any, stays visible with its "Updated" time | same |
| No permission | handled by the app's existing sign-in gate; no new state | — |
| Done | n/a (read-only) | n/a |

## 8. Findability
- Apps: fixed 12 rows, fits one screen; no search.
- Spaces can exceed a phone screen: filter by App (from the Apps section or a filter control on the section itself), filter by title text, sort by Last active (default) or Contributions. The list shows the first 50 with "Show more"; the count of matching spaces is always stated ("23 spaces").
- Phone: both sections stay on the one screen, Apps first. Each row must still show, without sideways scrolling: name, status or kind, Last active, Contributions. People, Spaces count and App(s) may move to a second line of the row. A "Spaces" jump link sits beside the Period control so the second section is one tap away. The app filter name stays visible while the Spaces list scrolls.

## 9. Relation to the Dashboard chart "Statements by App"
Different job, kept: the chart is a trend over time of one contribution type (new statements) by raw `sourceApp`; Activity is a snapshot of all contribution types for all apps. Two defects to fix when Activity ships:
1. Rename the chart "New statements by app / <period>" and give it a link "All apps: Activity", so nobody reads it as the list of active apps.
2. It must use the same app derivation and app names as Activity (today it shows raw `sourceApp` and "Unknown"; most Main, Sign, Join and Class statements fall into "Unknown"). If that is not done now, caption it "Only statements that carry an app tag".
Also rename the chart "New Discussions" to "New spaces" to retire the synonym.

## 10. Open questions and assumptions
- Assumed: "Space" is the general word, although the owner said "groups". Reason: Group is a StatementType and one of the kinds; one label for two concepts is a defect. If the owner prefers "Groups", rename the kind Group to "Community" or similar, not both.
- Assumed: Main is labelled "Main", not "Freedi" (the sidebar logo already says Freedi for the whole console).
- Assumed: a Quiet app shows "None in this period" rather than its true last date. Showing "Last active 3 months ago" answers "is this app dead?" and is worth one extra cheap read per app; decide with the callable's author.
- Assumed: Studio contributions are edits to processes by consultants; People for Studio therefore means staff, not participants. Say so in the row if kept.
- Open: Class lessons and Tables registrations bridged into one event: one Space or two? Assumed two rows, each with its own app.
- Open: should deleted or hidden spaces appear? Assumed yes, title shown, "Open" omitted when the space no longer exists.

## 11. Handoff to UX
Fixed by this spec: the labels in section 3; one screen at `/activity`, second in the sidebar; Period governs both sections; Apps before Spaces; 12 app rows always present; three statuses with Not measured never shown as zero; column sets and their order; default sort orders; app selection filters Spaces and lives in the URL; counts only, no participant names; the explanatory line, the "Updated" time and the partial-count note are always present when they apply; every state in section 7.
Yours to decide: the form of the Period control and of the rows (table, cards, how rows restack on a phone); how status and "Not measured" are told apart visually (not by colour alone); how the selected app and the filter are shown; whether Apps rows carry a small visual of relative volume; loading treatment; wording polish within the fixed labels.
