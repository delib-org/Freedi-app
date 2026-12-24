# Join: Presentation mode (Trello Ur0iQn2H) — IA spec

Status: draft, for Tal
Date: 2026-12-10
Builds on: `join-class-console-start.md` (the "show on the projector" pattern), the Projector theme lane (parallel, `statementSettings.projectorTheme`).
Hebrew marked (?) is a draft: write natural Hebrew.

## Decisions Tal made
1. Scope: all sub-questions of the one hub (main statement) the screen was opened from. Never across hubs.
2. Shown on a projector. Always projector-clear (Projector theme look), whatever the hub's own theme is.
3. Only a facilitator (admin) of that hub can open it.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Facilitator (admin of the hub, laptop on a projector) | Let the room see every new suggestion arrive, from all questions, in one place | Settings, admin controls, the facilitator panel, raw ids |
| The room (people in front of the projector, many on their phones) | See that their suggestion arrived and what others are proposing; scan to take part | Author names; hidden suggestions; hidden questions; scores while others are still evaluating |

## 2. Object model
| Object | Statement tree | Shown here |
|---|---|---|
| Workspace (hub) | `Statement`, `statementType: question`, `parentId: 'top'`, id = `:mid` | Title in the header |
| Question | `Statement`, `statementType: question`, `parentId = :mid`, not `hide` | Its title, in front of each suggestion |
| Suggestion | `Statement`, `statementType: option`, `parentId = question id` | One feed item |
| Feed item (view only, not stored) | `{ optionId, questionId, questionTitle, text, createdAt }` | One line in the list |

**What counts as a suggestion on this screen** (the same filters as `getVisibleOptions` / `getOrganizerSuggestions` in `lib/store.ts`):
- in: `statementType === option` under a question of this hub that is not hidden
- out: `hide === true`, `joinStatus === 'failed'`, `isCluster === true` (an AI merge, not a person's suggestion)
- out by default: organizer suggestions (`creatorRole === Role.admin`). They are seeded before the session and do not "arrive" (see §9, Q2)

Lifecycle of a feed item: *already there* (it existed when the screen opened: listed, no animation) → *arriving* (new after opening: animated in) → *on screen* → *dropped* (pushed off the bottom by newer items, or removed at once if it is hidden or deleted). Edited text updates in place without animation.

## 3. Labels
One name per concept. The card says "answer". Join's own dominant word is **suggestion / הצעה** (27 Hebrew strings, `solutions.add_suggestion`, `facilitator.delete_all`). The screen uses "suggestion" only.

| Concept | EN | HE | i18n key | Route | Code |
|---|---|---|---|---|---|
| The screen | Presentation mode | מצב הצגה | `facilitator.action.present` | `present` | `Presentation` view |
| Entry help | Show every new suggestion from all the questions here on one screen, for the projector. | כל הצעה חדשה מכל השאלות כאן, על מסך אחד למקרן. (?) | `facilitator.action.present.help` | — | — |
| Leave | Exit | יציאה | `presentation.exit` | — | — |
| Leave (aria) | Exit presentation mode | יציאה ממצב הצגה | `presentation.exitAria` | — | — |
| Full screen | Full screen | מסך מלא | `presentation.fullscreen` | — | — |
| Counter | 1 suggestion / {{count}} suggestions | הצעה אחת / {{count}} הצעות | `presentation.counter`, `presentation.counter_plural` | — | — |
| Empty, before the first suggestion | Waiting for the first suggestions… | מחכים להצעות הראשונות… | `presentation.empty` | — | — |
| No questions in the hub | No questions yet. | אין שאלות עדיין. | reuse `mainHub.empty` | — | — |
| QR line | Scan to take part | סורקים ומשתתפים (?) | `presentation.qr.label` | — | — |
| Feed (aria) | New suggestions, newest first | הצעות חדשות, החדשה למעלה (?) | `presentation.feedAria` | — | — |
| Item (aria) | {{question}}: {{suggestion}} | {{question}}: {{suggestion}} | `presentation.itemAria` | — | `PresentationItem` |
| No permission | Only facilitators of this workspace can open presentation mode. | רק מנחי המרחב יכולים לפתוח את מצב ההצגה. | `presentation.noPermission` | — | — |
| Back from no-permission | Back to the questions | חזרה לשאלות | `presentation.backToHub` | — | — |
| Loading / error / not found | (reuse) | (reuse) | `solutions.error.failed`, `solutions.error.not_found` | — | — |
| Hide a suggestion (if Q3 = yes) | Hide | הסתרה | reuse `admin.hide` | — | — |

The hub is called "workspace / מרחב", as in `facilitator.scope.notice`. A facilitator is "מנחה", as in `facilitator.panel.title`.
Synonyms to retire on this screen: answer / תשובה, solution / פתרון, option / אפשרות. The same synonyms are also used elsewhere in Join (`solutions.new_answers`, `solutions.error.no_options`, `solutions.counter.options`, `mainHub.delete.counting`). Cleaning those up is out of scope and needs its own card.
"Projector" is the name of the **theme**. It is not a second name for this screen. Never label the screen "Projector".
New keys: 12, added to all 7 locale files (`en, he, ar, de, es, fa, nl`).

## 4. Hierarchy
Role: Facilitator
0 My workspaces `/`
1   Workspace (hub) `/m/:mid`
2     Question `/m/:mid/q/:qid`
3       Suggestion chat `/m/:mid/q/:qid/s/:sid`
2     **Presentation mode `/m/:mid/present`** (a sibling of the questions, reached from the facilitator panel on the hub or on any of its questions)

Role: The room. No node of its own. Participants never route here. They watch it on the wall.

## 5. Navigation model
- **Global**: none on this screen. No BackButton, no FacilitatorPanel, no WizColFooter. The projector shows only the content.
- **Entry (one place)**: the facilitator panel, section "Live action" (no title, `id: 'live-action'`), placed right after "Follow me" and before "Show QR code". That section already holds everything for "the room, right now". The row is shown when `m.route.param('mid')` exists, both on the hub and inside a question of the hub. It is hidden on legacy `/q/:qid` links, where no hub exists.
- **Exit**: "Exit" in a corner of the header, and Esc. It returns to the route the facilitator came from (in-app history). If the screen was opened from a deep link, it returns to `/m/:mid`.
- **Contextual**: tapping the small QR enlarges it, using the existing `QRShare` presenter overlay (Esc closes the overlay first, then a second Esc exits the screen).
- **Deep link**: `/m/:mid/present` can be opened directly, for example on the laptop that drives the projector. It is guarded by `requireAuth` (as `/` is), so a signed-out facilitator goes to `/login?next=/m/:mid/present` and comes back. A signed-in person who is not an admin gets the no-permission state.
- **URL encoded in the QR**: the hub URL, `origin + /m/:mid`. Never `window.location.href` (that is what `MainHub` passes), because then scanning would open the presentation screen.
- **Follow me**: unchanged. Admins never follow (`!isAdmin()` in `subscribeMainStatement`). The view must resolve `checkAdminStatus` **before** `subscribeMainStatement`, in the same order as `MainHub`, or a cold deep link could redirect the facilitator's own screen away.

## 6. Task flows
Facilitator, open presentation mode (2 steps):
1. Hub or question: tap the facilitator handle "הנחיה".
2. Panel: tap "מצב הצגה". The screen opens on this device.

Facilitator, leave (1 step):
1. Presentation: "יציאה" or Esc. Back where they were.

Facilitator, take an offensive suggestion off the wall (v1: 1 step on a second device, or 3 steps on the same one):
- Phone already open on that question: tap "הסתרה" on the card. The item disappears from the wall live.
- Same laptop: Exit → open the question → "הסתרה". Three steps, while the text stays visible. See Q3.

The room, see my suggestion arrive (0 steps): a participant adds a suggestion in a question, and within about 1 s (plus any burst queue) it enters at the top of the wall.

## 7. Screen inventory
One screen.

| Screen | Route | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|---|
| Presentation mode | `/m/:mid/present` | Show every new suggestion of this workspace as "Question → suggestion", newest on top | No questions: `mainHub.empty`. Questions, no suggestions: `presentation.empty`, with the QR shown large | `SplashLoader` | `solutions.error.failed` / `solutions.error.not_found` | `presentation.noPermission` + "חזרה לשאלות" → `/m/:mid` | No end state. It runs until Exit. Closed questions stay in the feed |

**Layout content, top to bottom (UX decides the look):**
1. Header: workspace title (`main.statement`, one line, truncated with an ellipsis), the counter, a small QR with `presentation.qr.label`, then "מסך מלא" and "יציאה".
2. Feed: a list, newest first.

**Feed item content, exactly:**
- question title → suggestion text. The arrow points in the reading direction (← in Hebrew/Arabic/Persian, → in LTR). It is a mirrored icon, never a typed character, so it stays correct when a title mixes directions.
- No author, no time, no counters, no score. Join cards show no author today, and a projector is the most public place in the room. Scores would also bias evaluation while it is still going on (same principle as the MC "no eval indicators" rule).
- Question title: one line, ellipsis.
- Suggestion: up to 3 lines, ellipsis. The full text is on the question screen.
- Markdown and links in the suggestion are shown as plain text. Nothing on the wall is clickable.

**How many stay on screen:** as many as fit without scrolling (typically 5 to 8 at projector type size). The screen never scrolls. Older items are dropped from the bottom. Keep at most 30 in memory.

**First paint:** the newest existing suggestions fill the screen at once, without animation, so a screen opened mid-session is not empty. Only suggestions that arrive after opening are animated. Rule: everything in each listener's first snapshot is "already there".

**Animation, in words:**
- Arrival: the new item enters at the top. The items below glide down by one row (FLIP, reuse `lib/flipAnimate.ts`, `--dur-reorder`). The new item keeps a "new" emphasis for a few seconds, then settles.
- The bottom item leaves the screen as the list moves down. It does not jump.
- Bursts: arrivals wait in a queue and enter one at a time, at a steady pace (UX sets the pace, about 1 s). When the queue grows long, the pace speeds up. If the wall would fall more than about 10 s behind, the oldest queued items go straight into their place without their own entry animation. The wall always catches up, and order stays newest-first.
- Hidden or deleted while on screen: the item is removed and the rest close the gap. No emphasis.
- Reduced motion (`prefers-reduced-motion: reduce`): no movement. A new item appears in place and the "new" emphasis is static and fades by opacity only. The emphasis must not rely on colour alone.

## 8. Findability
Not a browsing screen. Nothing is searched. The question title on every item is the grouping. A longer history is on each question screen.

## 9. Open questions and assumptions
- Q1 (assumed **always**): the QR shows on this screen whether or not the hub's `showQR` toggle is on. That toggle governs the hub screen. Inviting people is half the point of the wall.
- Q2 (assumed **out**): are organizer suggestions included? If yes, they are listed like any other suggestion. Drop the `creatorRole` filter.
- Q3 (recommended **yes**, v1.1): a hide control on each item, shown only on pointer hover or keyboard focus so the room does not see controls. It reuses `setOptionFlag(hide)` and `admin.hide`. Without it, removing an offensive suggestion takes 3 steps on the same laptop while the text stays on the wall. A related question: should there be a hold, so suggestions appear only after a delay or approval? Not in v1.
- Q4 (assumed): the counter is the sum of `numberOfOptions` over the visible questions. It is server-maintained in `fn_statementCreation` / `fn_statement_updates`, so it is cheap and live through `subscribeSubQuestions`. It also counts hidden, organizer and merged suggestions, so it can be a little higher than what the wall shows. If an exact count is required, it costs one listener per question without a limit. Not recommended.
- Q5 (assumed): opening the screen does not change Follow me. The broadcasting indicator lives on the panel handle, which this screen does not render. The facilitator sees it again on Exit.
- Assumed: hub language. `subscribeMainStatement` already applies `defaultLanguage` / `forceLanguage`.
- If the scope decision changes to "across hubs", the route, the data plan and the entry point all change. This spec no longer holds.

## 10. Handoff to UX
Fixed by this spec: one screen and its route; the single entry point in the panel's Live action section; the Exit + Esc back path; item content (question title → suggestion, no author, no time, no score); newest on top; no scroll; first paint without animation; the burst and reduced-motion rules; all labels above; the QR encodes the hub URL.
Yours to decide: type sizes and how many rows fit; the arrow icon; the look of the "new" emphasis (not colour alone); the arrival pace and easing within the design guide; where the counter, QR and Exit sit in the header; whether "מסך מלא" is a button or automatic; how the Projector theme tokens are applied to this root, coordinated with the Projector theme lane.

## Data needs (for the implementer)
Reuse as-is, already live and primed from the hub cache:
- `loadMainStatement` + `subscribeMainStatement(mid)`: title, language, Follow me.
- `subscribeSubQuestions(mid)`: the question list, titles and `numberOfOptions`. Filter `hide !== true` yourself. `getSubQuestions()` keeps hidden questions in the list for admins.

New, in its own module (for example `lib/presentationFeed.ts`). It must not touch `store.ts`'s `allOptions` / `question`, and must not call `subscribeOptions`, which is a singleton for one question and resets the new-suggestions buffer:
- One listener per visible question: `where('parentId','==',qid)`, `where('statementType','==',StatementType.option)`, `orderBy('createdAt','desc')`, `limit(10)`, through `resilientOnSnapshot`.
- Attach and detach the listeners when the question set changes, memoised on the sorted id signature (same pattern as `subscribeClusterLinks`). Tear everything down in `onremove`.
- Merge, filter (§2), sort by `createdAt` desc, cap at 30.

- **Index**: `statements (parentId ASC, statementType ASC, createdAt DESC)` exists in `firestore.indexes.json`. Confirm it is live in prod (`wizcol-app`) before shipping: check the prod indexes, not the JSON. No new index is needed.
- **Rules**: same leaf-children shape as `subscribeOptions` (`asksForReadableLeaves`, judged by the parent). `orderBy` and `limit` do not change the rule. No rules change.
- **Why not one hub-wide query** (`topParentId == mid`): it would need a new index `(topParentId, statementType, createdAt DESC)` (only `topParentId + createdAt` and `topParentId + accessScope + createdAt` exist). It would depend on `isHostOfLevel(topParentId)` in the rules. And it would miss older suggestions whose `topParentId` was written before `childTopParentId` existed. Rejected for v1.
- **Cost**: about 10 × N reads on open (N = questions), then 1 read per new suggestion. Every evaluation rewrites an option document, so votes on the 10 newest suggestions per question also cost 1 read each. This is acceptable for a session screen. Do not raise the limit.

## Implementer checklist
- [ ] Route `'/m/:mid/present': requireAuth(Presentation)` in `apps/join/src/index.ts`.
- [ ] `views/Presentation.ts`: `ensureUser` → `loadMainStatement` → `checkAdminStatus(mid, creatorId)` → only then `subscribeMainStatement` + `subscribeSubQuestions` + the feed. Non-admin: the no-permission state, with no option listeners.
- [ ] `lib/presentationFeed.ts`: per-question listeners, §2 filters, first-snapshot "already there", arrival queue with catch-up, cap 30, teardown. Tests in `lib/__tests__/` (filters, merge order, queue catch-up, question-set diff).
- [ ] Facilitator panel: a "מצב הצגה" row in Live action (after Follow me), shown only when `mid` exists. It navigates to `/m/:mid/present`.
- [ ] `QRShare`: accept an optional `label` attribute (default stays `qrShare.label`). Pass `origin + /m/:mid` as the URL.
- [ ] Exit + Esc (Esc closes the QR overlay first). Back to the previous in-app route, else `/m/:mid`.
- [ ] Item: question title → suggestion, arrow mirrored in RTL, 1-line and 3-line clamps, plain text, `role="list"` with `presentation.itemAria`.
- [ ] FLIP on arrival (`flipAnimate.ts`), reduced-motion path, the "new" emphasis not by colour alone.
- [ ] Projector look forced on this root regardless of `statementSettings.projectorTheme` (coordinate with the Projector theme lane).
- [ ] 12 new keys in all 7 locale files. Reuse `mainHub.empty`, `solutions.error.*`, `admin.hide`.
- [ ] Optional: Screen Wake Lock while the screen is open, so the projector laptop does not sleep.
- [ ] Confirm the prod index; no rules or index deploy expected.
