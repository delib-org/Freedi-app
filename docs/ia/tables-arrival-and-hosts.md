# Tables: Arrival and table leads — IA spec

Status: draft
Date: 2026-12-08
Cards: Trello AQD3VUxx (arrival at the event), 7BELA59t (table leads)
Amends: [shared-table-assignment.md](shared-table-assignment.md) §2 lifecycle, §4 host stages, §6 publish flows; [tables-class-bridge.md](tables-class-bridge.md) §2 "Arrival" row, §3 Class "arrived" labels, §5.4 no-show row. Everything not named here stays as those specs say.
Host: tables.wizcol.com (`apps/tables`, Mithril). Locales: `apps/tables/src/lib/locales/{he,en,ar}.ts`, prefix `tableAssignment.`.

Tal's decisions (given): arrival is always on, not a setting; only people who arrived are seated; the host sees "registered but not here" and can mark someone by hand; a pre-registered person who scans sees their saved choices and may change them; registering during arrival counts as arriving. Registrants may tick "I can lead a table"; at most one lead per table; extra volunteers sit as ordinary people; spread leads so as many tables as possible get one; the lead sees "you lead table N", tablemates see who leads, the room screen may show it; the host sees and edits the mark in Manage people.
Decisions made in this spec are numbered **D1–D16** and listed in §9.

## 1. Audiences

| Audience | One-line goal | Must never see |
|---|---|---|
| Host (מארח/ת), the organiser, Google sign-in | Let people register ahead, start arrival at the door, seat only who came | Anyone's position or topic choices (unchanged) |
| Pre-registered participant, at the event | Say "I'm here" in one tap, or change my choices first | Others' answers; who else volunteered |
| Walk-in, at the event, never registered | Register and choose on the spot, get a table | The same |
| Table lead (מנחה שולחן), a participant who volunteered and was given a table | Know which table I lead | Anything a participant may not see; a lead has no extra rights |
| The room (projector) | Scan to get a table; later, who sits where and who leads each table | Positions, choices, who volunteered |

## 2. Object model

| Object | Meaning | Relations | Lifecycle |
|---|---|---|---|
| Arrival stage (שלב ההגעה) | The part of an open registration that runs at the event. **Not a new status** (D1): `registrationOpen` + NEW optional `arrivalOpenedAt` on `TableAssignment` | 1 per assignment | not started → open (host press) → over (at arrange). Forward only |
| Arrival (הגעה) of one registration | "This person is in the room" | 0..1 per registration; NEW optional `arrivedAt` on the name card (`TableAssignmentRosterEntry`), server-written | not here → here; the host can undo before arranging (§7 edge cases) |
| Lead volunteer mark | "I can lead a table" | 0..1 per registration; NEW optional `canLeadTable` on the name card | set by the person until arranging; by the host any time before `ended` |
| Table lead (מנחה שולחן) | The one person who leads a table | 0..1 per table. **Derived, never stored** (D10): the earliest-registered member of the table who carries the mark | follows the table's members and the marks |
| Arrange (שיבוץ לשולחנות) | The host's one press that ends arrival and seats the people who arrived | 1 per assignment | ranked: close + compute preview, then publish; split-by-topic: close + publish |

Rules of the model:

- **Seating input = people who arrived at the moment of arranging** (D3). Nobody else is seated, whatever they registered. Arrivals after that moment are latecomers (§7).
- **Registering while arrival is open, or after publishing, is arriving.** So is saving choices while arrival is open (D5). "אני כאן" is the one-tap path when nothing changes.
- **Sessions that never opened arrival** (closed or published before this ships, and old choose-a-table sessions) seat everyone registered, as today (D2). No migration.
- **No new picklist values** anywhere (strict-schema trap): arrival and leads are new optional fields only. The host's "Arrival" screen is derived from `status` + `arrivalOpenedAt`.
- **Privacy:** both marks live on the name card, which the host reads and registered people may read once tables are public. Arrival and volunteering are not answers; positions and choices stay on the private record. A volunteer who was not given a table is visible there only through raw reads; no screen shows it (§1). Flag for privacy-guardian, not a blocker.
- **Statement tree:** unchanged; none of these are Statements.

## 3. Labels

(?) marks Hebrew or Arabic proposed here, to be checked by a native speaker. Every key goes into `he.ts`, `en.ts` and `ar.ts`.

| Concept | EN | HE | AR | i18n key | Code | Synonyms to retire |
|---|---|---|---|---|---|---|
| The stage | Arrival | הגעה | الوصول | `tableAssignment.arrival` | `arrivalOpenedAt` | check-in, נוכחות, "registration closed" as a pre-event stage |
| Start it (host) | Start arrival | פתיחת ההגעה (?) | بدء الوصول (?) | `.arrival.open`; `.arrival.open.hint`: "עושים את זה כשהמפגש מתחיל. מי שמגיע סורק את הקוד." (?) | `tablesOpenArrival` NEW callable | "close registration" before the event |
| Stage pill | Arrival open | ההגעה פתוחה (?) | الوصول مفتوح (?) | `.status.arrival` (derived, not a status) | — | — |
| Participant action | I'm here | אני כאן | أنا هنا | `.arrival.imHere` | `tablesArrive` NEW callable | "הגעתי", confirm attendance |
| Arrived, a person (self) | You're here | אתם כאן (?) | أنتم هنا (?) | `.arrival.youAreHere` | `arrivedAt` set | — |
| Arrived, a count | {{count}} here | {{count}} כבר כאן | {{count}} هنا | `.arrival.here.*` (plural) | — | — |
| Not here yet (until arranging) | Not here yet | עוד לא הגיעו | لم يصلوا بعد | `.arrival.notYet` | `arrivedAt` absent | "no-show" in UI |
| Did not come (after arranging) | Did not come | לא הגיעו | لم يحضروا (?) | `.arrival.didNotCome` | — | "no-show" in UI |
| Host marks by hand | Mark as here / Not here | סימון שהגיע/ה / לא הגיע/ה (?) | تسجيل الوصول / لم يصل (?) | `.arrival.mark`, `.arrival.unmark` | `tablesMarkArrival` NEW callable | — |
| The seating press (all modes) | Arrange tables | שיבוץ לשולחנות | التوزيع على الطاولات (?) | `.arrange` (NEW, replaces `.live.close` "סגירה וחלוקה לשולחנות", `.live.close.direct` "סגירת ההרשמה וקביעת השולחנות", `.control.registrationClosed` for new sessions) | — | "close and split", "חלוקה לשולחנות" as a button (it is the product's name for the whole assignment) |
| Arrange note (ranked) | Nobody sees the tables until you check and publish | (value of `.live.closeNote`, kept) | (kept) | `.arrange.note` (renamed key) | — | — |
| Nobody here yet | Nobody is here yet | עוד אף אחד לא הגיע (?) | لم يصل أحد بعد (?) | `.arrange.nobody` | — | — |
| Being arranged (participant) | Tables are being arranged. One moment | השולחנות מסודרים עכשיו. עוד רגע (?) | يجري توزيع الطاولات الآن (?) | `.stage.arranging` | stage `arranging` | — |
| Table lead | Table lead | מנחה שולחן | ميسّر/ة الطاولة (?) | `.tableLead` | derived lead; `canLeadTable` | table host, מארח/ת שולחן, ראש שולחן, captain |
| Volunteer checkbox (participant) | I can lead a table | אשמח להנחות שולחן | يمكنني تيسير طاولة (?) | `.tableLead.volunteer`; `.tableLead.volunteer.hint`: "לפתוח את השיחה ולדאוג שכולם יישמעו. לא חובה." (?) | `canLeadTable` | — |
| Volunteer tag + filter (host) | Volunteered to lead | התנדבו להנחות (?) | تطوّعوا للتيسير (?) | `.tableLead.volunteered` (tag and filter chip) | — | — |
| Host toggles the mark | Can lead / Remove | הוספה כמנחה שולחן / הסרה ממנחי השולחנות (?) | (?) | `.tableLead.markAdd`, `.tableLead.markRemove` | `tablesMarkLead` NEW callable | — |
| Lead, on My table (self) | You lead this table | אתם מנחים את השולחן הזה (?) | أنتم تيسّرون هذه الطاولة (?) | `.myTable.youLead` | — | — |
| Lead, on My table (others) and room screen | Table lead: {{name}} | מנחה השולחן: {{name}} | ميسّر/ة الطاولة: {{name}} (?) | `.myTable.lead` | — | — |
| Coverage (host) | {{leads}} of {{tables}} tables have a lead | ל־{{leads}} מתוך {{tables}} שולחנות יש מנחה (?) | (?) | `.tableLead.coverage` | — | — |

Value changes to existing keys (all three files):
- `tableAssignment.home.count.*` today says "{{count}} כבר כאן" for **registered** people. "Here" now means arrived, so its value becomes "{{count}} כבר נרשמו" (?) / "{{count}} already registered" before arrival; during arrival the screen uses `.arrival.here.*`. (One label for two concepts is the defect this fixes.)
- `tableAssignment.waiting.step.closing` ("המארח סוגר את ההרשמה") and `.waiting.step.closed` are retired; NEW `.waiting.step.arrival` "ביום המפגש: סורקים את הקוד ולוחצים 'אני כאן'" (?) and `.waiting.step.arranging` "המארח משבץ לשולחנות" (?).
- `tableAssignment.roomScreen.scan` during arrival: NEW `.roomScreen.scan.arrival` "סרקו את הקוד כדי לקבל שולחן" (?) (covers both the pre-registered and walk-ins).
- `tableAssignment.count.unseated` / `.participants.unseated` keep their text but now count only people who arrived and have no seat.

Name clash check: Tables locales use מארח/ת / Host / المضيف for the organiser and never use מנחה, lead or ميسّر, so "מנחה שולחן / Table lead / ميسّر الطاولة" is free. "מנחה" alone stays retired as a name for the organiser (shared-table-assignment §3): always write it with "שולחן". Class has one string calling the teacher "המנחה" (`frozen.aria_disabled`); if Class ever shows table leads, that string must say "המורה" first (D15).

Class (`apps/join-class/src/lib/locales/bridge/*.ts`, 7 languages), D14: Class's "arrived" means "entered the discussion on a device", a different fact from arrival at the event. Values change: `console.register_ahead.arrived` → "{{arrived}} מתוך {{registered}} נכנסו לדיון" (?); `table.not_arrived` → "עוד לא נכנסו לדיון" (?); `console.no_device.pick_reserved` → "מהמשובצים שעוד לא נכנסו" (?); the copied-tables line's "עוד לא הגיעו" → "עוד לא נכנסו". The bridge spec's object "Arrival" is renamed "Entry" (כניסה לדיון). Class's stored ledger field `arrivedAt` and `classRegistration.arrivedCount` keep their names (stored data, server-only); new code calls the concept entry. Accepted debt, listed in §9.

## 4. Hierarchy

Role: Host. Routes unchanged; one stage screen per state at `/host/sessions/:id`.

```text
0 My table assignments                        /host
1   Table assignment, by state                /host/sessions/:id
      draft                                  → Setup                (primary: פתיחת ההרשמה)
      registrationOpen, arrival not started  → Registration open    (primary: פתיחת ההגעה)       CHANGED
      registrationOpen, arrival open         → Arrival              (primary: שיבוץ לשולחנות)    NEW state
      registrationClosed (ranked)            → Assignment preview   (primary: פרסום השיבוץ)
      published / ended                      → Published assignment
2     Assignment preview                      …/preview     (arrived people only)
2     Published assignment                    …/assignment  (leads shown; did-not-come count)
2     Manage people                           …/participants (arrival + lead marks, filters)
2     Room screen                             …/screen      (scan to get a table; who sits where + leads)
```

Role: Participant. Home `/sessions/:id` shows one state (full list in §7).

```text
0 The link, by state                          /sessions/:id
      … existing states … | arrive (NEW) | waiting, here (NEW variant) | arranging (NEW)
1   Name (+ "I can lead a table")             /sessions/:id/name   (also step 1 of a walk-in)
1   Rank topics / Choose a topic              /sessions/:id/preferences
1   My position                               /sessions/:id/position
1   My table (+ lead line)                    /sessions/:id/my-table
```

Role: The room: `/host/sessions/:id/screen`, unchanged route.

## 5. Navigation model

- **Global, local, modals:** unchanged. No new routes, no new modals. Arrival is a state of the host's stage screen and of the participant's home.
- **One primary action per host stage** (§4 table). The old pre-event "סגירת הרשמה" is gone for every session that can open arrival (D4): registration stays open from opening until arranging, so walk-ins can register at the door. The registration cap is the limit for hosts who fear too many.
- **Contextual, host:** the Arrival screen's big number opens Manage people filtered to "עוד לא הגיעו" (one tap to mark someone by hand). "הצגה על המסך" stays on Registration open and Arrival.
- **Participant forward path:** the QR and the link are the same as for pre-registration (`/sessions/:id`); nothing new to share. A pre-registered person on the same browser lands on "arrive"; anyone else lands on the name step.
- **Back paths:** editing details during arrival returns to the arrive state, which by then shows "אתם כאן" (saving counted as arriving).
- **Deep links:** unchanged. Old links (`/sessions/:id/topics`, etc.) still redirect home, which now resolves arrival states.

### 5.1 Another device and return by full name (D6)

Pre-registered choices cannot follow a person to a new device: a name is not a secret (audit S2), so a claim never carries answers. At the event the person re-answers, which is the walk-in path (3 short steps). The session's `allowReturnByName` switch keeps its meaning and is not forced on during arrival:
- **Switch on:** the "is this you?" question appears as today; "yes" makes a new, empty registration marked `claimedByName`, which arrives as it saves. The old card is never marked here, so it ends as "לא הגיעו" next to the "המשיך בשם" card, and the host can see the pair.
- **Switch off:** a new registration under the same name, arriving as it saves. The old card ends as "לא הגיעו".
Either way the person is seated once and the absent card is not. The only difference is the extra question and the link the host sees. The personal Class link (bridge §5.1) is not used for this: it opens Class, not Tables.

## 6. Task flows

Participant, pre-registered, same phone, no change: **1 step.** Scan → home shows "arrive" with their saved details → "אני כאן" → "אתם כאן, מחכים לשולחנות".
Participant, pre-registered, changes mind: **3 steps** (2 without a position question). Scan → "עריכת הפרטים" → Rank / Choose a topic → Position "שמירה". Saving counts as arriving.
Participant, pre-registered, other phone: **3 steps** (+1 with the "is this you?" question). Same as a walk-in (§5.1).
Walk-in: **3 steps** (+1 if the host set an explanation page). Scan → Name (+ optional "אשמח להנחות שולחן") → Rank / Choose a topic → Position "שמירה" → "אתם כאן". One-topic session: 2 steps (name, position).
Did not come in time, arrives after arranging: **1 step.** Scan → "אני כאן" → split-by-topic: My table at once (or "מחכים לשולחן" if the topic is full); ranked: "מחכים לשולחן" until the host seats latecomers.
Volunteer to lead: **0 extra steps.** A checkbox on the name step, editable with "עריכת הפרטים" until arranging.
Find my table, lead or not: **1 step** (unchanged), plus the lead line.

Host, event day, ranked: **3 presses.**
1. Registration open — "פתיחת ההגעה" → Arrival; "הצגה על המסך" if wanted.
2. Arrival — watch "N כבר כאן · M עוד לא הגיעו"; "שיבוץ לשולחנות" (closes, computes over the arrived, opens the preview).
3. Preview — "פרסום השיבוץ". (D7: the preview stays: a published seating pins people and cannot be undone in front of the room.)
Host, event day, split-by-topic: **2 presses.** "פתיחת ההגעה"; "שיבוץ לשולחנות" (closes and publishes; the one-person-topic flag stays).
Host, mark someone here by hand: **3 steps.** Arrival → tap the "not here" count (Manage people, filtered) → search the name → "סימון שהגיע/ה".
Host, add or remove a lead mark: **2 steps.** Manage people → search → toggle.
Host, seat latecomers (ranked): unchanged ("חישוב מחדש" keeps everyone seated where they are and seats only arrived latecomers).

## 7. Screen inventory and states

What changes per screen. Unlisted screens and states are unchanged.

| Screen | Route | Single job | What changes |
|---|---|---|---|
| My table assignments | `/host` | Find an assignment | Pill "ההגעה פתוחה" for sessions in the arrival stage |
| Setup | `/host/new`, `/host/sessions/:id` | Describe and open | Nothing to set (arrival and leads are not settings). UX may add one sentence on what happens at the event |
| Registration open (HostLive) | `/host/sessions/:id` | Share the link before the event | Primary becomes "פתיחת ההגעה" with its hint; "סגירה וחלוקה…" removed; adds "{{n}} התנדבו להנחות". Empty (0 registered): still offers arrival (an event with no pre-registration needs two presses: open registration, start arrival) |
| Arrival (HostLive, NEW state) | `/host/sessions/:id` | Watch people arrive, then arrange | Big number = here; secondary: "עוד לא הגיעו" (link, filtered list), registered at the door; QR and room screen; split mode: topic counts of arrived people; lead coverage estimate. Primary "שיבוץ לשולחנות"; disabled with "עוד אף אחד לא הגיע" at 0; ranked below 5 here: the existing too-few reason, worded for arrivals |
| Assignment preview | `…/preview` | Decide to publish | Input = arrived at arranging. Tables show the lead. Not stale when someone arrives later (they are latecomers); stale when the host unmarks or removes someone in it (as remove does today) |
| Published assignment | `…/assignment` | See the live tables | Lead marked on each table; "לא הגיעו: N" (link to the filtered list); latecomers = arrived and unseated only |
| Manage people | `…/participants` | Check, mark, remove | Filters: הכול / כבר כאן / עוד לא הגיעו (after arranging: לא הגיעו) / התנדבו להנחות. Per row: arrival mark, lead mark, existing tags. Counts card adds here and not here. Unmark arrival is refused for a seated person (Remove frees a seat) |
| Room screen | `…/screen` | Before: scan to get a table. After: who sits where | Arrival: scan line "סרקו את הקוד כדי לקבל שולחן" and "N כבר כאן". After publishing: the lead's name marked at each table. Never volunteers who do not lead |
| Link home, before arrival | `/sessions/:id` | Register ahead | Count reads "כבר נרשמו"; registration unchanged |
| Name step | `/sessions/:id` and `…/name` | Start with a name | Adds the optional checkbox "אשמח להנחות שולחן" with its hint. During arrival the step count hint is unchanged |
| Waiting, before arrival | `/sessions/:id` | Know it is saved | Timeline: נרשמתם → ביום המפגש: "אני כאן" → המארח משבץ → השולחנות מתפרסמים |
| Arrive (NEW) | `/sessions/:id` | Say I'm here | Registered, not arrived, arrival open (or later). Shows name and saved details (the existing details block). Primary "אני כאן"; secondary "עריכת הפרטים". No choices saved yet: "אני כאן" still works, then the existing "נשאר לבחור" prompt. After arranging: the lead line "השולחנות כבר פורסמו. לוחצים ונמצא לכם מקום" (?) |
| Waiting, here (variant) | `/sessions/:id` | Know I am counted | "אתם כאן. מחכים לשולחנות" (?); edit and cancel stay until arranging |
| Arranging (NEW) | `/sessions/:id` | Wait a moment | Not registered while the ranked preview is open (`registrationClosed` of an arrival session). Flips by itself to the name step when published. A registered person here still sees "arrive" and may tap |
| My table | `…/my-table` | Know where to sit | Lead: "אתם מנחים את השולחן הזה". Others: "מנחה השולחן: {{name}}" above the tablemates. No lead: no line |
| Waiting for a seat | `/sessions/:id` | Know the host will seat me | Unchanged; now also reached by late "אני כאן" |
| Cancel participation | modal | Leave | Allowed after arriving, until arranging (deletes the registration as today). After publishing: unseated only (unchanged) |

Participant stage order (for `participantStage`): notOpen · name · **arrive** · waiting / **waiting-here** · **arranging** · waitingClosed · checkingSeat · waitingForSeat · myTable · cancelled · removed · closedNotRegistered · ended.

### 7.1 Seating with leads (D9–D11)

- **Priority** when seating: seat sizes and the split rule, then choices, then the balance limit, then lead coverage. A volunteer is never moved off a choice to lead; coverage may use the engine's normal freedom inside the tolerance.
- **Split-by-topic:** after a topic is split, its volunteers go one per table, round-robin, before anyone else fills the seats. Table sizes do not change.
- **Ranked:** the engine prefers layouts that give more tables a lead (one volunteer per table where it can). Engineering detail for the engine owner.
- **Who leads** a table with two volunteers: the one who registered first (the derived rule). The other sits as anyone else and sees the lead's name.
- **After publishing:** a latecomer volunteer seated at a table with no lead becomes its lead; the host adding a mark to a seated person at a leadless table makes them lead; removing the lead's mark (or removing the person) passes the table to its next volunteer, or leaves it without.
- **Person's own checkbox** is editable until arranging; after that only the host changes marks.

### 7.2 Edge cases

| Case | Rule |
|---|---|
| Arrives after arranging | Latecomer, the existing path: split → emptiest table of their topic with a free seat, else "מחכים לשולחן"; ranked → the host's recompute seats arrived latecomers only |
| Arrives in the ranked preview window | Recorded; a latecomer once published. Does not make the preview stale (D8) |
| Walk-in in the ranked preview window | "Arranging" state; registers when published (latecomer) |
| Cancels after arriving | Allowed until arranging; the registration is deleted |
| Host unmarks before arranging | Back to "not here"; the phone shows "arrive" again |
| Host unmarks someone in a ready preview | Preview goes stale, recompute |
| Host unmarks a seated person | Refused; Remove is the tool (frees the seat) |
| Host marks a no-show here after publishing | Latecomer (split: seated at once; ranked: next recompute) |
| A registered person without a phone | The host marks them here; they are seated and read their table on the room screen |
| Same person arrived on two devices | Two cards, both seated. The host sees the same name twice (and "המשיך בשם" when the switch is on) and removes one |
| "I'm here" from home | Honour system; the host unmarks. No geofence, no code |
| Zero arrived | "שיבוץ לשולחנות" disabled with the reason |
| One-topic session | Arrival works; no topic step, "arrive" shows the position answer only |
| Old choose-a-table sessions (`direct` without `splitByTopic`) | Keep today's flow: no arrival, no leads (D12) |
| Sessions already closed or published when this ships | Everyone registered counts as arrived (D2) |

### 7.3 Class bridge (D13–D15)

- **Copying the seating** brings only seated people, so only people who arrived. No-shows are no longer reserved seats; a reserved seat now means "here and seated, has not entered the discussion yet" (label change in §3).
- **Entering Class** by personal link or by name for a registration that has not arrived **is** arriving (same server path as "אני כאן"). Before arranging: counted. After the seating is copied: the Class walk-in seat rule applies, as for any latecomer (bridge §5.4 row "No-show" is replaced by this).
- **Class's close button** mirrors the Tables primary action through the same paths: "פתיחת ההגעה" while arrival has not started, "שיבוץ לשולחנות" after. It never arranges a session whose arrival did not start.
- **Leads in Class:** the copy carries who leads (derived by the same rule). Showing it on Class screens is a follow-up, not in this spec; Class's "המנחה" string must change first (§3).

## 8. Findability

- Manage people: search by name (kept) plus the four filter chips of §7; the Arrival screen deep-links to "עוד לא הגיעו". Long lists stay sorted by name.
- Published assignment and room screen: tables by number; the lead listed first at each table.
- Participants never search: the link puts them on their own state.

## 9. Decisions, open questions, assumptions

Decided here (Tal to confirm):
- D1 Arrival is a flag (`arrivalOpenedAt`), not a new status: no picklist change for old PWA clients or Class.
- D2 A session that never opened arrival seats everyone registered (legacy, no migration).
- D3 Seating input is who arrived at the moment of pressing "שיבוץ לשולחנות".
- D4 No pre-event "close registration" in new flows; registration runs until arranging.
- D5 Any save during arrival counts as arriving; registering during arrival or after publishing too.
- D6 Return by name: switch respected, not forced on; answers never follow a name; the absent card becomes "לא הגיעו".
- D7 Ranked keeps the preview (arrange → check → publish); split publishes in the one press. Alternative for Tal: auto-publish when the verdict is "good".
- D8 Arrivals after the press never make the preview stale; host unmarks/removals do.
- D9 Lead coverage ranks below choices and balance.
- D10 The lead is derived (earliest-registered volunteer at the table), never stored.
- D11 The person edits their mark until arranging; the host any time before `ended`.
- D12 Old choose-a-table sessions: no arrival, no leads.
- D13 Entering Class counts as arriving.
- D14 Class's "arrived" labels become "נכנסו לדיון"; stored Class fields keep their names (debt).
- D15 Class does not show leads yet.
- D16 Lead volunteering is always offered (no Setup switch), like arrival.

Open: whether "פתיחת ההגעה" and "ההגעה פתוחה" read well (alternative "המפגש מתחיל"); whether a host who wants no leads needs a switch (D16); whether to auto-open arrival when an event has no pre-registration (today: two presses); Arabic for every (?) row; privacy-guardian check of marks on the name card.

Assumptions: arrival is honour-based (no geofence or door code); one press opens arrival for the whole room; the registration cap counts registrations, not arrivals.

## 10. Handoff to UX

Fixed by this spec: no new routes; arrival is a state of the stage screen and of the home; the one primary action per stage (§4); "אני כאן" is one tap with saved details shown; saving during arrival is arriving; the labels of §3 and the retired "כבר כאן" for registered; filters and marks in Manage people; the lead rule and where it shows (My table, preview, published, room screen); the edge cases of §7.2; the Class label changes.

Yours to decide (ux-ui-architect, ui-design-system-architect): how the Arrival screen balances "here", "not here yet" and the QR; how the arrive state shows saved details without looking like a form; how the volunteer checkbox and its hint sit under the name field; how a lead is marked on a table card and the room screen; the filter chip look; whether Setup says a sentence about arrival; the copy of every (?) label; the Arabic texts.
