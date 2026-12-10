# WizCol Timer: speaking-turn timer — IA spec

Status: draft v2 (adds phases and sharing by QR; new labels and defects D9 to D16 await Tal's yes)
Date: 2026-12-02
Scope: standalone PWA at `apps/timer`. No login, no backend, works offline. v2 keeps that: phases travel inside a link, never through a server.

## 1. Audiences
There are no roles and no login; the audiences differ only in what they do.

| Audience | One-line goal | Must never see |
|---|---|---|
| Facilitator | Give every speaker the same turn length, per phase of the meeting, and put the same phases on every phone in the room | Sign-in, accounts, anything that needs a network |
| Participant (own phone, scanned the QR) | Open the timer already set like everyone else's, and move to the next phase in one tap | A setup step before the first turn |
| Speaker and room (look from a distance) | See how much of the turn is left, and scan the QR from their seat | Controls or text that compete with the digits |

## 2. Object model
- **Turn**: one speaker's slot. States: `running` → `paused` ⇄ `running` → `timeUp`. Not saved; a reload returns to Set.
- **Turn length**: the one setting a turn starts with. 0:15 to 30:00 in 15 s steps. Saved on the device.
- **Preset**: a fixed turn length (0:30, 1:00, 2:00, 3:00, 5:00, 10:00). Offered only when the device has no phases.
- **Phase** (new): a part of the meeting with its own turn length. Properties: name (optional, up to 20 characters) and turn length (same bounds). A phase without a name is shown as "Phase 1", "Phase 2" by its position, in the reader's own language.
- **Phases** (new): the ordered list of 0 to 6 phases on this device. Saved on the device together with which phase is selected. The list has **no noun of its own** ("plan", "agenda", "setup" are all rejected): the UI only ever says "Phases", which is one word less to learn and to translate. Zero phases = the app behaves exactly as v1.
- **Selected phase**: zero or one. Choosing a phase sets the turn length to that phase's length. Changing the length with − / + deselects it (a custom length) and does not change the phase itself.
- **Link** (new): the phases written into a URL; the QR code is the same link as a picture. A link is an **import, not a connection**: opening it copies the phases to the device once. Nothing is synchronised afterwards, and every phone runs its own turns.
- **Last stretch**, **Gong**, **Language**: unchanged from v1 (last 30 s or last half of a short turn; volume incl. 0; en, he, ar, fa, de, es, nl). The last stretch is shown by rising soap bubbles (brown, amber, blue) and one soft bip, not by a colour change of the digits.

Statement tree: **no mapping**. Nothing here is a Statement and nothing is written to Firestore.

Naming: **turn** is the object, **turn length** its setting, **phase** a named turn length for one part of the meeting. "Timer" is only the product name; "time" appears only in "Time's up". "Round", "stage", "step", "part" are synonyms to keep out.

## 3. Labels
Keys live under `timer.*` (in code: `apps/timer/src/lib/strings.ts`); every key is needed in all seven languages. Digits are `m:ss`, Western, always left-to-right.

Unchanged from v1 (see `strings.ts`): `appName`, `turnLength` (Turn length / אורך התור), `less`, `more`, `start`, `pause`, `resume`, `paused`, `tapToPause`, `reset`, `timeUp`, `nextTurn` (Next speaker / התור הבא), `changeTurnLength`, `settings`, `gongVolume`, `language`, `close`, `screenMaySleep`.

Changed:

| Concept | EN | HE | Key |
|---|---|---|---|
| Slogan | Supporting wise decisions | תומכים בהחלטות נבונות | `timer.slogan` |

New:

| Concept | EN | HE | Key |
|---|---|---|---|
| The list; name of the picker on Set; title of the editor | Phases | שלבים | `timer.phases` |
| Door on Set to the editor | Phases and sharing | שלבים ושיתוף | `timer.phasesAndSharing` |
| Phase without a name; also the hint in the name field | Phase {n} | שלב {n} | `timer.phaseN` |
| Name field (spoken name) | Phase name | שם השלב | `timer.phaseName` |
| Add a phase | Add phase | הוספת שלב | `timer.addPhase` |
| Remove one phase (spoken name) | Remove {name} | הסרת {name} | `timer.removePhase` |
| Editor with no phases | Give each part of the meeting its own turn length. Then share it, so every phone shows the same phases. | קבעו אורך תור לכל חלק במפגש. אחר כך שתפו, כדי שבכל הטלפונים יופיעו אותם שלבים. | `timer.phasesIntro` |
| The list is full | Up to {max} phases | עד {max} שלבים | `timer.phasesFull` |
| Remove all phases | Clear phases | ניקוי השלבים | `timer.clearPhases` |
| Question before clearing | Remove all phases from this device? | להסיר את כל השלבים מהמכשיר הזה? | `timer.clearPhasesConfirm` |
| Do not clear | Cancel | ביטול | `timer.cancel` |
| Leave the editor or Share, to Set | Done | סיום | `timer.done` |
| Door from the editor to Share; title of Share | Share | שיתוף | `timer.share` |
| What scanning does, and that it is not live | Scanning the code opens WizCol Timer with these phases. Each phone counts on its own. | סריקת הקוד פותחת את WizCol Timer עם השלבים האלה. כל טלפון סופר בנפרד. | `timer.shareIntro` |
| Text of the QR image | QR code that opens WizCol Timer with these phases | קוד QR שפותח את WizCol Timer עם השלבים האלה | `timer.qrAlt` |
| Copy the link | Copy link | העתקת הקישור | `timer.copyLink` |
| Link was copied | Link copied | הקישור הועתק | `timer.linkCopied` |
| Hand the link to another app (device share sheet) | Send link | שליחת הקישור | `timer.sendLink` |
| From Share back to the editor | Back | חזרה | `timer.back` |
| Notice on Set after a link was imported | Phases loaded from the link | השלבים נטענו מהקישור | `timer.phasesLoaded` |
| Notice on Set when a link had nothing usable | The phases in this link could not be read | לא ניתן לקרוא את השלבים שבקישור | `timer.linkInvalid` |

Notes: "Share" is the place, "Send link" the action inside it, so one label never names two things. Hebrew uses verbal nouns (הוספת, הסרת, שליחת) and plural imperatives, so nothing is gendered. Phase names typed by the facilitator are content: they travel in the link as typed and are not translated.

## 4. Hierarchy
0 Timer (one route) — one scheme: the states of one Turn, in sequence
1   Set (home)
2     Settings (overlay)
2     Phases (full-screen editor)
3       Share (QR and link)
1   Running
1   Paused
1   Time's up

Depth is three at most. Settings and Phases are reachable **only from Set**: neither is needed mid-turn and neither may be one stray tap from the countdown.

## 5. Navigation model
- Global: none. The footer (logo + slogan) is identity; it is not a link.
- Set → Start → Running → (tap digits or Pause) Paused → Continue → Running. Running or Paused → Reset → Set. Running → 0:00 → Time's up → Next speaker → Running (same length, same phase), or → Change turn length → Set.
- Set → Phases and sharing → Phases → Done → Set. Phases → Share → Back → Phases, or Share → Done → Set.
- Device back closes the top layer (Share, then Phases or Settings); on Set it leaves the app.
- Edits in Phases apply at once; there is no Save and no Cancel. Done only leaves.
- URL: `/` and `/?p=<seconds>[:<name>]&p=…`, one `p` per phase, in order, name URL-encoded. Example: `/?p=120:Opening&p=300:Discussion`; `/?p=120` is one phase without a name ("set the turn length for everybody").
- A link always opens Set. On opening: the phases are validated (below), saved to the device, the first phase is selected, and Set shows `phasesLoaded`. The link is then spent: a reload must not import it again over later local edits. Opening `/` (or the installed app) shows whatever the device holds.
- Validation, per phase: seconds missing or not a number → that phase is dropped; out of bounds → moved to the nearest bound; not a 15 s multiple → rounded to one; name trimmed and cut to 20 characters and shown as plain text only; more than 6 → the first 6 are kept. If nothing usable is left, the device's own phases stay untouched and Set shows `linkInvalid`.

## 6. Task flows
- **Facilitator, create and share** (2 phases): Set, tap Phases and sharing → Phases, tap Add phase, name it, set its length → Add phase, name it, set its length → tap Share → the room scans → Done → Set, tap Start. 4 taps to reach the QR plus the editing of each phase; 2 more to the first turn.
- **Facilitator, one turn length for everybody**: Set (length already chosen) → Phases and sharing → Add phase (takes the current turn length) → Share. 3 taps to the QR.
- **Participant, scan to first turn**: scan with the phone camera (outside the app) → Set opens with the phases, first one selected → Start. 1 tap in the app.
- **Switch phase**: on Set, 1 tap on the phase (then Start). After a turn: Time's up → Change turn length → tap the phase → Start, 3 taps. Mid-turn: Reset → phase → Start, 3 taps.
- **Next speaker in the same phase**: Time's up → Next speaker. 1 tap (unchanged).
- **Clear phases**: Set → Phases and sharing → Clear phases → confirm. 3 taps; Set shows presets again.

## 7. Screen inventory
One route. Nothing is fetched and nobody signs in, so "loading" and "no permission" do not exist.

| Screen / state | Single job | What is here | Edge states with a designed place |
|---|---|---|---|
| Set | Choose the turn length and start | Turn length, − / +, Start, gear, Phases and sharing, footer. **Either** presets (no phases) **or** the phase picker (1 to 6 phases, each showing name and length), never both | Custom length: no phase selected, tapping a phase returns to it. One phase: a picker of one. Notices `phasesLoaded` / `linkInvalid` after a link. First run: 1:00. `screenMaySleep` when Wake Lock is missing |
| Settings | Gong volume and language | Volume, language list, Close | Volume 0: no gong |
| Phases | Define the phases | Per phase: name field, turn length with − / +, remove. Add phase, Share, Clear phases, Done | Empty: `phasesIntro` + Add phase; Share and Clear phases absent. Full (6): Add phase gives way to `phasesFull`. A new phase takes the previous phase's length (the first takes the current turn length). Removing the selected phase leaves a custom length |
| Share | Put these phases on other phones | QR code, `shareIntro`, the link, Copy link, Send link, Back, Done | No share sheet on the device: Send link absent. Copy refused by the browser: the link stays visible and selectable. Works offline (the code is drawn on the device) |
| Running / Paused | Show the time left / that the turn is stopped | Digits, Pause or Continue, Reset, footer, **name of the selected phase** (absent for a custom length or with no phases) | Last stretch. Back from background: time recomputed; if it ended meanwhile, Time's up and one gong |
| Time's up | Hand over to the next speaker | 0:00, phase name, Next speaker, Change turn length, footer | Gong muted: the state reads the same |

## 8. Findability
Nothing to search. The longest lists are seven languages and six phases; the six-phase cap exists so the picker never needs scrolling or search.

## 9. Defects and risks, with the fix taken
v1 defects D1 to D8 (labels, Paused state, Reset meaning, text for Time's up, inert footer, handover time) stand as decided and are built. D5 changes: the slogan is now "Supporting wise decisions"; Join, Class and shared-i18n still say "Smart decisions by WizCol", so there are two slogans until Tal picks one for all apps.

- **D9. "Phase" already means something else in the code.** `Turn['phase']`, `ScreenModel.phase` and `data-phase` hold the turn's *state* (set, running, paused, timeUp). With this feature one word names two concepts. Fix: rename the existing field to `state` (the spec has always called these states) before `Phase` is added as a type.
- **D10. A second link replaces the phases.** Scanning at the next event, or opening someone else's link on the facilitator's own phone, overwrites the list. Fix taken: replace without asking (a question on every scan would tax every participant) and say so with `phasesLoaded`. Cost accepted: a facilitator can lose up to six lines of setup.
- **D11. "Shared" can be read as "live".** Participants may expect the facilitator's Start, or a later edit, to reach their phone. Fix: `shareIntro` says each phone counts on its own; after editing, the facilitator shows the QR again. No version check is added.
- **D12. Anyone can edit their copy.** With no roles, a participant can change a phase and drift from the room. Accepted (agreed with Tal); rescanning restores it.
- **D13. − / + silently leaves the shared length.** A stray tap deselects the phase. Fix: the picker then shows nothing selected, and one tap on the phase returns. The phase name is absent in Running, so the drift is visible there too.
- **D14. Long names and six phases on a phone.** Six "name + length" items do not fit one row at phone width, and long Hebrew names make the QR dense and hard to scan from a seat (each Hebrew letter costs six characters in a link). Fix at IA level: 20-character cap, six-phase cap, and the rule that every phase is visible on Set without a hidden overflow. The form (row, wrap, list) is UX's; scan distance with six long Hebrew names must be tested, and the cap lowered if it fails.
- **D15. Order in RTL.** Presets and digits are forced left-to-right; phases are a sequence in the meeting, so they follow the reading direction (first phase on the right in he, ar, fa). Only the `m:ss` inside each stays left-to-right.
- **D16. Bad or hostile links.** A hand-edited or cut-off link must never break Set or inject markup. Fix: the validation rules in section 5; names are plain text only.

## 10. Open questions and assumptions
1. Caps of 6 phases and 20 characters are assumptions (see D14).
2. **Installed app on iPhone**: a web app added to the home screen may keep storage apart from Safari, so phases scanned in Safari may not appear in the installed app. Engineering must test; if so, the installed app needs its own way in (out of scope here).
3. No "Next phase" door on Time's up: moving on happens once per phase, and 3 taps via Set is accepted. Adding it would put a second primary action beside Next speaker.
4. Time's up stays at 0:00, one gong; a reload loses the running turn; no count of speakers or rounds (all as v1).
5. Hebrew slogan: built as תומכים בהחלטות נבונות ("wise", as Tal asked), distinct from the "smart" (חכמות) slogan in Join. All seven languages are translated.
6. The new logo is an asset change only; its text alternative stays "WizCol".

## 11. Handoff to UX
Fixed by this spec: objects and their names; every label and key in section 3; presets and the phase picker never appear together; the picker is a single choice that shows every phase with name and length; Settings and Phases only from Set; Share only from Phases; edits apply at once; the link format and validation; phases follow reading direction; the phase name appears in Running, Paused and Time's up.

Yours to decide (ux-ui-architect, then ui-design-system-architect; accessibility-expert for the picker and the QR):
- The form of the phase picker for 1, 3 and 6 phases at phone width, and how "nothing selected" looks without relying on colour.
- How the Phases and sharing door sits on Set beside the gear without competing with Start.
- Where the phase name sits relative to the digits, and that it never shrinks them.
- Whether Clear phases uses the confirm question or an undo; how the two notices appear and leave.
- QR size and contrast for scanning from a seat, in portrait and landscape; whether the link text is shown in full or shortened.
- Layout of a phase row in the editor (name field, − / +, remove) in RTL.
