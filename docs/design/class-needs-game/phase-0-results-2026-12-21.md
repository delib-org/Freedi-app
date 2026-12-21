# Needs game: Phase 0 results, 2026-12-21

One page for the decision to start building screens. Nothing here is deployed.
All student sentences in the AI tests are synthetic (brief D24).

| Risk | Result | Verdict |
|---|---|---|
| 0a. AI joins the class's needs into 10 | Answers in 12 s for 95% of runs (limit 20 s). Jokes, curses and instructions to the model left out in every run. **Both needs that only two students raised stayed separate in 80% of runs; the target was 90%.** | **Target missed. Go, by the owner's decision (brief D30)**, with the teacher checking the joins |
| 0b. AI counts the needs a proposal answers | 95.9% agreement with the labels, 1.7 s. "Everything for everyone" gets 0. A sentence that tries to steer the model changed 6 of 40 answers, but only one of them upwards, by one need. The displayed count was exact in 146 of 200 checks. | **Go.** The steering row fails as written. |
| 0c. Slow entry | On an emulated slow phone: 3.2 s to 3.0 s. The suspected causes of the one-minute wait (reCAPTCHA, a cold function, the school network) cannot be reproduced locally. | **Not known** until measured on a real phone against production |
| 0d. Dragging a proposal under a need | 9 of 9 tasks on the first try in all three modes, by script on 3 emulated phones. Three 45-word proposals fill a phone screen, so dragging from a card always needs scrolling. | **Not known** until students try it |
| 0e. Automatic clock, 30 phones | 12 of 12 moves in each of three scenarios, 95% within 0.8 s (target 1.5 s), no errors. Local emulator with 160 ms added. | **Go** |

Details: [ai-eval](ai-eval-2026-12-21.md), [clock test](clock-test-2026-12-21.md),
[entry speed](../../performance/join-class.md). The AI numbers were counted a second time
from the raw runs with a separate script, and match.

## What the 0a miss looks like

A need raised by two students is joined to a neighbour, and the wording no longer shows it.
In 2 of 20 runs the student whose diabetes app must stay open was joined to "contact with parents".

## Decisions for the owner

1. **AI joining. Decided (brief D30):** keep it, and the teacher sees the students' sentences under
   each need before the pick opens.
2. **Up to 12 needs** when a class really wrote 12 different ones. Changes D7; not tested.
3. **Read Appendix A** of the AI report: 3 questions, 3 runs each. Pass is at most 2 edits per list.
4. **Drag test** on at least 3 Android phones and 2 iPhones:
   `node docs/design/class-needs-game/drag-test-server.mjs`, then `--summary`.
5. **Deploy the entry work** (Class hosting and the function `classResolveCode`), then measure on a
   cheap Android phone. One instance stays warm, at a small monthly cost.

## Known before the build goes on

- Class's first download has 0.3 kB left under its size limit, so the game must load separately.
- 7 `shared-types` test suites and the `e2e-lesson` script fail, and fail the same way without this work.
- Not run: the opening-panel and projector browser tests. `e2e-entry` stops at the emulator's Google
  popup and still looks for the old word "שיעור".
