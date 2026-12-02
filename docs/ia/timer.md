# WizCol Timer: speaking-turn timer — IA spec

Status: draft (product decisions agreed with Tal; labels and defects below await his yes)
Date: 2026-12-02
Supersedes: none. New standalone PWA at `apps/timer`. No login, no backend, works offline.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Facilitator (holds the device) | Give every speaker the same length of time, with one tap per speaker | Sign-in, accounts, anything that needs a network |
| Speaker and room (look at the device from a distance) | See how much of the turn is left | Controls or text that compete with the digits |

## 2. Object model
- **Turn**: one speaker's slot. States: `running` → `paused` ⇄ `running` → `timeUp`. Not saved; a reload returns to Set.
- **Turn length**: the one setting a turn is started with. 0:15 to 30:00 in 15 s steps (bounds are an assumption). Saved on the device.
- **Preset**: a fixed turn length (0:30, 1:00, 2:00, 3:00, 5:00, 10:00). A length reached with − / + that matches no preset leaves no preset selected.
- **Last stretch**: the end of a running turn: the last 30 s, or the last half of a turn of a minute or less. Derived, never set by the user.
- **Gong**: the sound at `timeUp`. One property: volume (0 = silent is allowed). Saved on the device.
- **Language**: en, he, ar, fa, de, es, nl. First run follows the device language, falls back to en. Saved on the device.

Statement tree: **no mapping**. Nothing here is a Statement and nothing is written to Firestore; this is a tool beside the deliberation, not content in it.

Naming decision: **turn** is the object, **turn length** is its setting. **Timer** is only the product name. **Time** is used only in the idiom "Time's up". Reason: the app exists to make *turns* equal; "time" and "timer" are both ambiguous between the setting, the countdown and the app.

## 3. Labels
Keys live under `timer.*`; every key is needed in all seven languages (en and he given here, the rest to translate). Presets and the countdown are digits (`m:ss`, Western digits, always left-to-right, also in he/ar/fa) and are not translated.

| Concept | EN label | HE label | i18n key | Code name | Synonyms to retire |
|---|---|---|---|---|---|
| Product | WizCol Timer | WizCol Timer (not translated) | `timer.appName` | — | — |
| Turn length (heading of Set) | Turn length | אורך התור | `timer.turnLength` | `turnLength` | "time", "duration" |
| Shorter by 15 s (spoken name of −) | 15 seconds less | 15 שניות פחות | `timer.less` | `stepDown` | — |
| Longer by 15 s (spoken name of +) | 15 seconds more | 15 שניות יותר | `timer.more` | `stepUp` | — |
| Start a turn | Start | התחלה | `timer.start` | `startTurn` | — |
| Pause (spoken name of the digits) | Pause | השהיה | `timer.pause` | `pauseTurn` | "stop" |
| Paused state, visible | Paused. Tap to continue | בהשהיה. הקישו להמשך | `timer.paused` | `paused` | "resume" |
| Reset (stop this turn, back to Set) | Reset | איפוס | `timer.reset` | `resetTurn` | "stop", "cancel" |
| Turn ended (announced, see D6) | Time's up | הזמן נגמר | `timer.timeUp` | `timeUp` | "done", "finished" |
| Start the next turn, same length | Next speaker | התור הבא | `timer.nextTurn` | `nextTurn` | "restart", "again" |
| Back to Set from Time's up | Change turn length | שינוי אורך התור | `timer.changeTurnLength` | — | **"Change time"** (D1) |
| Settings | Settings | הגדרות | `timer.settings` | `settings` | — |
| Gong volume | Gong volume | עוצמת הגונג | `timer.gongVolume` | `gongVolume` | "sound" |
| Language | Language | שפה | `timer.language` | `language` | — |
| Close settings | Close | סגירה | `timer.close` | — | — |
| Screen may sleep | The screen may turn off during a turn | המסך עלול לכבות במהלך התור | `timer.screenMaySleep` | `wakeLockUnsupported` | — |
| Slogan | Supporting smart decisions | תומכים בהחלטות חכמות (?) | `timer.slogan` | — | see D5 |

Hebrew notes: "Next speaker" is rendered **התור הבא** ("next turn") because הדובר הבא is masculine; the same problem exists in ar, de and es, so translators get the note "gender-neutral, 'next turn' is fine". Languages in the picker are listed by their own names (English, עברית, العربية, فارسی, Deutsch, Español, Nederlands), never translated.

## 4. Hierarchy
Role: Facilitator (the only role that touches the device)
0 Timer (one screen, one route) — shows one of four states
1   Set (home)
2     Settings (overlay on Set)
1   Running
1   Paused
1   Time's up (depth 2 at most; one scheme: the states of one Turn, in sequence)

## 5. Navigation model
- Global: none. The footer (logo + slogan) is identity, present in every state.
- Local: the state's own controls.
  - Set → Start → Running. Set → gear → Settings → Close → Set.
  - Running → tap digits → Paused → tap digits → Running.
  - Running or Paused → Reset → Set (turn length kept).
  - Running → reaches 0:00 → Time's up (gong).
  - Time's up → Next speaker → Running (same length). Time's up → Change turn length → Set.
- Back paths: every state reaches Set in one tap. Device back closes Settings if open; otherwise it leaves the app as usual (no in-app history).
- URL: `/` only. No deep links. States are not routes, so a shared link always opens Set.
- Settings is reachable **only from Set**: it is never needed mid-turn and must not be one stray tap from the countdown.

## 6. Task flows
Role: Facilitator
- Run the first turn (2 steps; 1 if the remembered length is right): Set, tap a preset or − / + → Set, tap Start.
- Hand over to the next speaker (1 step): Time's up, tap Next speaker.
- Change the turn length between speakers (3 steps): Time's up, tap Change turn length → Set, tap a preset → Set, tap Start.
- Interrupt a turn (1 step each way): Running, tap the digits (Paused); tap again to continue. Reset abandons the turn.

## 7. Screen inventory
One route (`/`). "Loading", "error" and "no permission" do not exist: nothing is fetched and nobody signs in.

| State | Single job | What is here | Edge states with a designed place |
|---|---|---|---|
| Set | Choose the turn length and start | Turn length, presets, − / +, Start, gear, footer | First run: 1:00 selected (assumption). At the 0:15 / 30:00 bound the − / + stops. Wake Lock unsupported: `screenMaySleep` shown here, before the turn, where it can still be acted on |
| Settings | Set gong volume and language | Volume (gong plays on release), language list, Close | Volume 0: no gong plays; Time's up is still fully visible |
| Running | Show the time left | Digits, Reset, footer | Last stretch. Back from background or a locked screen: time left is recomputed from the clock; if the turn ended meanwhile, go straight to Time's up and play the gong once |
| Paused | Show that the turn is stopped and how to continue | Frozen digits, `paused` text, Reset, footer | Last stretch stays marked while paused |
| Time's up | Hand over to the next speaker | 0:00, Next speaker, Change turn length, footer | Gong blocked or muted by the device: the state reads the same without sound |

## 8. Findability
Nothing to search. The longest list is seven languages.

## 9. IA defects in the agreed design, and the fix taken in this spec
- **D1. Two names for one concept.** "Change time" (Time's up) names what Set calls the turn length. Fixed: "Change turn length".
- **D2. Paused was a state with no place.** The brief has three states, but tap-to-pause creates a fourth with no sign that the turn is stopped. A stray touch on a screen-sized target then silently gives one speaker extra time, which is the one thing the app must not do. Fixed: Paused is a named state with visible text that also teaches the way back.
- **D3. Pause has no visible door.** Tapping the digits is undiscoverable. Minimum fix taken: the digits carry the spoken name "Pause", and the Paused text teaches the gesture after the first use. Whether Running also shows a visible cue is a UX decision (handoff).
- **D4. "Reset" was undefined.** It could mean "restart this turn" or "go back to Set". Fixed: Reset ends the turn and returns to Set with the length kept, so restarting the same turn is Reset + Start (2 taps). Consequence accepted: Set has two doors with two labels (Reset from Running, Change turn length from Time's up) because one abandons a turn and the other does not.
- **D5. A second slogan.** `discoverWizCol` / `poweredByWizCol` already say "Smart decisions by WizCol" / "החלטות חכמות על ידי WizCol" in Join, Class and shared-i18n. "Supporting smart decisions" is a new variant. Kept as agreed, but Tal should pick one slogan for all apps.
- **D6. The end of a turn is signalled by sound and colour only.** With volume 0, a muted phone or a colour-blind reader, "Time's up" has no words. Fixed at IA level: the state has a text name (`timer.timeUp`) that is at least announced to assistive tech; whether it is also visible is for UX.
- **D7. The footer can end a turn.** If the logo is a link, a touch during Running leaves the app. Fixed: the footer is not a link while a turn is running or paused.
- **D8. Handover time is charged to the next speaker.** "Next speaker" starts the countdown at once. Accepted: the facilitator taps when the speaker begins. No "get ready" state is added.

## 10. Open questions and assumptions
1. Bounds 0:15 to 30:00 and first-run default 1:00 are assumptions.
2. Time's up stays at 0:00; it does not count overtime, and the gong plays once and does not repeat.
3. No count of speakers or rounds, and no sharing of a turn length by link (`/?t=120`). Either would add an object and needs a new spec pass.
4. A reload or a closed tab loses the running turn and returns to Set.
5. Whether strings live in `packages/shared-i18n` or in app-local locale files (as Join does) is an engineering choice; the keys above hold either way.

## 11. Handoff to UX
Fixed by this spec: the four states and their transitions; every label and key in section 3; Settings only from Set; one tap to Set from every state; Paused and Time's up are named in words; the footer is inert during a turn.

Yours to decide (ux-ui-architect, then ui-design-system-architect; accessibility-expert for D3 and D6):
- How Running hints that the digits pause (D3), and how to protect against a stray touch without adding a step.
- How Paused and the last stretch are shown without relying on colour alone.
- Whether "Time's up" is visible text or announced only.
- How the footer coexists with digits that fill the screen, in portrait and landscape.
- Where the `screenMaySleep` line sits on Set, and whether Settings is a sheet, a dialog or a panel.
- Mirroring for he / ar / fa: which side − and + sit on (the digits themselves stay left-to-right).
