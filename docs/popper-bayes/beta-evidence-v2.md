# `beta-evidence-v2`: the same argument counts once

**Status: agreed and built**, 2026-12-04. Changes one thing in [the mechanism](./sign-research-mode-mechanism.md): repetition added up. Code: `packages/evidence/src/sameArgument.ts`, `functions/src/researchMode/sameArguments.ts`.

## The problem

In v1 every argument added its own weight, even one that repeats another. Ten critiques that say the same weak thing, each rejected by the same two people, lift C from 0.50 to 0.81. It is one test, counted ten times.

## The rule

Arguments **of the same kind, on the same parent, that make the same point** form a group. A group counts as **one argument**:

| Part | Value for the group | Why |
|---|---|---|
| Force, severity | The highest in the group | The point is judged in its strongest form |
| Examinations | Each **person** counts once, by the synth counting rule (the average of their answers) | One person is one examiner, however often the point is written |
| Own arguments | Nobody who wrote one of them is counted | A claim is not tested by its authors |
| Arguments under them | All together, grouped by the same rule | An answer to one formulation answers the point |

An argument that nobody examined adds nothing to its group, its force and severity included. It still waits, and still holds up a replacement, so a new objection taken for a repeat by mistake is not passed over. Nothing else in v1 changes; with no groups, the numbers are exactly those of v1.

### Why not simply count the strongest one alone

It opens a way to attack. Three people reject a critique (C = 0.62). Somebody posts it again in other words, and one person endorses the new copy. The copy now "stands" better than the original, so the test survived would vanish. With examinations pooled, the earlier three still count.

## Who says it is the same point

**The synth method already in the platform**, not a new one: *geometry proposes, judgement disposes* (see [clustering and synthesis](<../clusters and synthesis/clustering-and-synthesis.md>)).

| Step | Reused | In Research Mode |
|---|---|---|
| Find candidates | `embedding-service` | Arguments of the same kind on the same parent; `text-embedding-3-large`; the 10 nearest above 0.45 |
| Decide | `semantic-equivalence-service`, through its verdict cache | Only the verdict `same` joins. Similarity alone never does, however high |
| No chains | `refineComponent`, unanimous | A, B and C are one group only if every two of them agree |
| Failure | Same | An error means "not the same": counted separately, as in v1 |
| One person, one voice | The synth counting rule | A person's answers inside a group are averaged; endorse and reject together cancel out |

What is **not** reused is the live pipeline around it: it creates a new merged statement and writes a title for it. Here nothing is written or hidden. Each argument stays in its author's words, marked "Counted together with ...".

It is automatic, as in synth. An **admin can separate** an argument from those it is counted with; they are not joined again unless the admin undoes it.

### Checked on arguments (2026-12-04)

Synth was tested on proposals, so the judge was run unchanged on 24 pairs of invented arguments (English and Hebrew: 11 saying the same, 13 made to be confusing, such as "contradicts 4.2" and "contradicts 5.1", or "too short" and "too long"). Three runs each:

- **Judge: 24 of 24 correct in all three runs.** No false merge.
- **Similarity alone could not decide.** Same-point pairs ranged from 0.56 to 0.86, different-point pairs from 0.58 to 0.87 (3-large, the text as written, no context). This is why the candidate floor is low and the judge always decides. The small model put one true Hebrew pair at 0.41, below the floor; hence 3-large.

Limits: 24 short pairs, invented by the same author as this proposal. On real proposals synth did less well than on its benchmark (about 94 to 96% of merges right in the November replay). Real arguments should be checked the same way.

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

- A pair is judged once, when the newer argument is posted. If the AI failed then, they stay separate.
- Two answers under two copies are compared only if the copies were already grouped when the second was posted.
- Ten **different** weak critiques still add up to 0.81. That is ten tests; their weakness should show in a low severity, which is the AI's judgment.
- Repeats on two different parents are not found.
- Arguments that the judge calls `related` stay separate, and add up.
- The candidate floor (0.45) and 10 neighbours come from the synth pipeline and are not tuned to arguments.
