# Proposal: `beta-evidence-v2`, the same argument counts once

**Status: proposed, not built.** 2026-12-04. Changes one thing in [the mechanism](./sign-research-mode-mechanism.md): limit 1, "repetition adds up". To be built only once the test values below are agreed.

## The problem

Today every argument adds its own weight, even one that repeats another. Ten critiques that say the same weak thing, each rejected by the same two people, lift C from 0.50 to 0.81. It is one test, counted ten times.

## The rule

Arguments **of the same kind, on the same parent, that make the same point** form a group. A group counts as **one argument**:

| Part | Value for the group | Why |
|---|---|---|
| Force, severity | The highest in the group | The point is judged in its strongest form |
| Examinations | Each **person** counts once, with their latest answer | One person is one examiner, however often the point is written |
| Own arguments | Nobody who wrote one of them is counted | A claim is not tested by its authors |
| Arguments under them | All together, grouped by the same rule | An answer to one formulation answers the point |

An argument that nobody examined adds nothing to its group, its force and severity included. Nothing else in v1 changes; with no groups, the numbers are exactly those of v1.

### Why not simply count the strongest one alone

It opens a way to attack. Three people reject a critique (C = 0.62). Somebody posts it again in other words, and one person endorses the new copy. The copy now "stands" better than the original, so the test survived would vanish. With examinations pooled, the earlier three still count.

## Who says it is the same point

- **The AI suggests**, when it scores an argument: it is shown the earlier ones beside it and may name one that makes the same point. Only at confidence of 0.8 or more. If unsure, or if it fails: not a repeat.
- **Merging needs a person too.** The mark shows as "Same point as ...?"; it counts once somebody other than the author of either argument confirms it. The AI alone never changes a score. Wrongly merging two different critiques would silence one, which is worse than counting twice.
- **An admin can separate them** again. Both acts are kept.

This keeps to the rule of v1: the AI senses, people decide.

## Test values (tolerance 0.01)

| Case | v1 | v2 |
|---|---|---|
| Ten repeats of a weak critique (severity 0.25), each rejected by the same 2 people | 0.81 | **0.57** |
| The same, each rejected by 2 different people (20 in all) | 0.81 | **0.60** |
| Five repeated strengthenings (0.15), each endorsed by the same 2 people | 0.66 | **0.54** |
| Five **different** strengthenings (0.15), each endorsed by 2 people | 0.66 | **0.66** |
| A critique (0.8 / 0.4) rejected by 3 | 0.62 | **0.62** |
| ... reposted, nobody examined the copy | 0.62 | **0.62** |
| ... reposted, one other person endorses the copy | 0.50 | **0.59** |
| Two repeats of a standing critique (0.8 / 0.4), both endorsed by the same 3 | 0.22 | **0.31** |
| The same point at 0.5 / 0.2 and at 0.8 / 0.4, both endorsed by the same 3 | 0.25 | **0.31** |
| The ten-step scenario (no repeats) | 0.30 and 0.64 | **unchanged** |

Properties: the order of posting does not matter; a repeat that nobody examined changes nothing; if nobody changes an answer, adding repeats examined by the same people leaves C as it is.

## Existing documents

No migration. Arguments already there have no marks, so their numbers stay. Numbers of replaced wordings keep the version they were computed with.

## What remains

- Ten **different** weak critiques still add up to 0.81. That is ten tests; their weakness should show in a low severity, which is the AI's judgment.
- Repeats on two different parents are not found.
- Whether 0.8 is the right confidence is a guess.
