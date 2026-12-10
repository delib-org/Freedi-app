# The Popper-Bayes mechanism in Sign's Research Mode

Version `beta-evidence-v2`. December 2026. Sections 4 and 5 describe the model as of v1; the one change, arguments that make the same point count once, is in [v2](./beta-evidence-v2.md). Off by default; a document admin turns it on.

**Status.** A conjecture. Its parameters were set by hand and checked on one scenario agreed in advance and on a discussion simulated by five AI researchers. No real group has used it. Section 9 says what would show it wrong.

**For whom.** Small groups (5 to 20 people) agreeing on the wording of a document, paragraph by paragraph.

---

## 1. The problem

Two simple ways of choosing a wording each fail in their own way.

- **Voting** measures what people want. A wording can be wanted by everyone and still contradict another section.
- **Arguing** shows what is wrong with a wording, but not how much weight an objection deserves, or when there has been enough of it.

*On Deliberation* (Ch. 6) divides the work: the Popperian half decides which ideas survive criticism, and the Bayesian half decides how much belief the evidence so far justifies. The mechanism gives each half its own number, and never lets one stand in for the other.

## 2. Two quantities, never mixed

| | **Evaluation (E)** | **Corroboration (C)** |
|---|---|---|
| Question | How much do people want this wording? | Which tests has it survived? |
| Comes from | Votes for and against the wording | Only the critiques and strengthenings under it |
| Range | -1 to 1 | 0 to 1 |
| Start | 0 | 0.5, "not yet tested" |

**Why apart.** If votes entered C, a popular wording would look well tested. If C entered E, a person's values would be overruled by an argument. Kept apart, they show the most useful case: *wanted, but not holding up*.

**C is not the probability that a wording is true**, nor a forecast. It is a record of tests, with a measure of how many there were. Popper rejected reading corroboration as a probability of truth; we respect that by what the number is taken to mean, while using probability to keep the record honest about how little may be known.

## 3. The tree

```
Paragraph
 ├─ Wording (the current text)
 │   ├─ Critique ──── Critique of the critique ──── ...
 │   └─ Strengthening
 └─ Wording (proposed)
```

| Choice | Why |
|---|---|
| Arguments hang on one wording, not on the paragraph | Changing a word may answer an objection. A test is a test of these words only |
| Two kinds only, chosen by the author: **critique**, **strengthen** | Every argument has to say what it does. A comment that does neither cannot move anything |
| Arguments can be argued with, to any depth | A critique is a claim too, and may be wrong. Nothing is settled by being said first or last |
| A new wording starts from zero, even when it improves an older one | It has passed no test yet. Old arguments stay in sight and can be raised again |

## 4. How an argument becomes evidence

Three separate questions are asked of an argument, by different judges.

| Question | Who answers | Why |
|---|---|---|
| **Is it valid?** | People: endorse, reject, or "can't judge". Also the arguments under it | Judging is the group's work. The AI never sets validity |
| **If it is valid, how much damage would it do?** (force, 0 to 0.9) | AI | The same scale for everyone, and no second round of voting |
| **How demanding a test is it?** (severity, 0 to 0.5) | AI | After Mayo: passing a test counts only as far as failing was likely |

Rules around them:

| Rule | Why |
|---|---|
| **Nobody examines their own argument** | A claim is not tested by its author |
| **Nobody evaluates their own proposal** | The same reason |
| **"Can't judge" is stored and counts for nothing** | Honest ignorance is neither support nor opposition. It only takes the argument off that person's list |
| **An argument nobody examined moves nothing** | Posting must not be a way of winning. Ten unexamined critiques weigh zero |
| **An argument may carry a source link** | A claim only its author could check cannot be tested by others |
| **The AI is told to assume the argument is valid** | So that "how bad if true" does not become a hidden opinion on "is it true" |
| **Below 0.5 AI confidence, the author's own choice of direction stands** | As in Chat: an unsure model does not overrule a person |
| **No hierarchy of evidence types** (anecdote to meta-analysis) | Arguments about wording are mostly practical: "ambiguous", "contradicts 4.2", "the funder requires it". Such a ladder would misjudge them |
| **If the AI fails: force 0.5, severity 0.25, and the discussion goes on** | A failed model must not stop people |
| **Researchers are anonymous by default** | An argument should be judged by what it says. An admin can show names |
| **Votes from before the mode, and from visitors without an account, are not counted** | They were not cast under these rules, and one visitor could be many |

## 5. The mathematics

Every wording and every argument is a Beta distribution: a belief together with how much stands behind it.

```
prior              alpha = beta = 2
argument           alpha += endorsements      beta += rejections
wording            no votes enter

stands(node)       = P(theta > 0.5)
x(child)           = 2 * stands(child) - 1            0 = no influence

critique, x > 0    beta  += W * force    * x          it stands
critique, x < 0    alpha += W * severity * (-x)       the parent survived it
strengthen, x > 0  alpha += W * severity * x
strengthen, x <= 0 nothing

C  = alpha / (alpha + beta)
E  = sum(evaluations) / (count + 1)
RS = E * C  if E > 0,  otherwise E
```

Defaults: `W = 4`, `forceMax = 0.9`, `severityMax = 0.5`. Code: `packages/evidence/src/betaEvidence.ts`.

### Why each part

**A Beta distribution, not one number.** An argument with no votes and one with five for and five against both have a mean of 0.5, and they are not the same thing. The distribution keeps the difference. It gives an interval (80%), a measure of how much testing there was (`alpha + beta - 4`), and the probability that one wording holds up better than another. This is the book's demand that three evaluators should not weigh like three hundred.

**A prior of 2 and 2.** Even, so that untested is neither good nor bad. Strong enough that one person decides nothing alone: the mean moves from 0.50 to 0.60 on the first endorsement. It equals the `k = 4` shrinkage that Chat already uses.

**`stands` = P(theta > 0.5), and not the mean.** What an argument may pass upward is how sure we are that it is valid at all. It grows with the number of examiners and then flattens:

| Endorsements | 0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| stands | 0.50 | 0.69 | 0.81 | 0.89 | 0.94 | 0.96 |

**`x = 2 * stands - 1`.** Turns "as likely as not" into exactly zero influence. Unexamined arguments and evenly split ones therefore move nothing, with no special rule.

**The sides are not symmetric (0.9 against 0.5).** Popper: a standing critique tells more than a survived one. One critique (force 0.8, severity 0.4):

| Examiners | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| it stands: C | 0.38 | 0.33 | 0.31 | 0.29 |
| it fails: C | 0.57 | 0.60 | 0.62 | 0.63 |

**A wording that survives a critique ends above where it started.** Not back where it was. This is the heart of the Popperian half: criticism answered is the only way to earn standing as a tested wording.

**Nothing is ever fully refuted or proved.** The strongest possible single critique, endorsed by everyone, leaves C at 0.26. The strongest one survived brings it to 0.67. A single counter-example should bite, not annihilate, and no amount of testing is proof.

**A strengthening that fails does no harm.** Somebody's bad argument for a wording is not a fault of the wording. If it lowered C, an opponent could write foolish support on purpose. (Popper-Hebbian chose the opposite; see section 8.)

**Arguments are added up (`W * force * x`)**, so each is read as a number of votes: a fully established, fully decisive argument is worth about four. `W` is the one value an admin may need to change, and its effect is direct:

| W | One endorsement | Three endorsements |
|---|---|---|
| 2 | 0.43 | 0.38 |
| **4** | **0.38** | **0.31** |
| 8 | 0.31 | 0.22 |

**E is drawn toward zero by one neutral vote.** One person in favour gives 0.5, not 1.

**RS discounts support, never opposition.** If people want a wording, its poor test record weakens the case. If they do not want it, surviving every test does not make them want it. Taken from `realistic_support_paper.md` without its risk term: a person's own attitude to risk is already inside their vote.

## 6. Words before numbers

The screen shows a word; the numbers are there on request.

| Word | When, in this order |
|---|---|
| Not yet tested | No argument examined |
| Barely tested | One argument examined |
| Refuted | C at most 0.35, and a critique stands |
| Holding up | C at least 0.6, **and a critique was survived** |
| Barely tested | C at least 0.6 through support alone |
| Contested | Anything else |

**Why support alone is not "holding up".** A claim that was only praised has not been tested. The July review called this the "empty claim" blind spot; this is our answer to it.

**"Wanted, but not holding up"** is marked when E is above 0, at least two people voted, C is below 0.45 and something was examined.

## 7. When one wording replaces another

All must hold, for the whole waiting period (7 days), and then an admin confirms.

| Condition | Why |
|---|---|
| It leads on RS, above 0 and above the current wording | It has to be wanted, not only defensible |
| At least one critique of it was examined, and it survived | No text gets in untested |
| P(C of the leader > C of the current) is at least 0.9 | Not just ahead, but clearly ahead given how little was tested |
| No argument waits, on either wording | An unexamined objection moves no score, but it does stop the closing. So it can be neither used as a weapon nor ignored |
| Seven days | Time for somebody to object |

- **Pauses the clock:** a waiting argument, an argument still being scored, a frozen document.
- **Starts it again:** another leader, a condition no longer met, a new proposal, changed settings, a changed text. A new conjecture deserves its own time.
- **A person confirms.** The numbers open the door; somebody accountable walks through it. The confirmation looks at everything again, and refuses while a vote or an argument is not yet counted.
- **The old wording is kept** with its tests and its numbers. A replaced text is a result, not waste.
- **Tests stay with the words they tested.** If a tested text is changed outside the mode, the new words start from zero.
- **The current text gets no privilege** beyond its own uncertainty.

## 8. Three mechanisms in the platform

They use similar words. **Their scores are not comparable.** The first two columns follow the July review.

| | Popper-Hebbian (main app) | Chat | **Sign Research Mode** |
|---|---|---|---|
| Structure | A list of evidence on an idea | Tree | Tree, per wording |
| Method | Repeated up and down steps | Shrinkage, noisy-OR, DF-QuAD | Beta posterior at every node |
| Start | 0.6 | 0.5 | 0.5 |
| Uncertainty | None | In the shrinkage | An interval, and a comparison |
| Votes on the idea itself | Blended in half and half | Enter its score | Kept out of corroboration |
| Failed support | Lowers the idea | Adds less | Nothing |
| Survived critique | Nothing of its own | Still lowers a little | Raises |
| AI sets | Type and direction of evidence | Direction and evidence class | Force and severity only |
| Marks the untested | Partly | No | Yes |

**Why a third, and not one of the others.** Popper-Hebbian has no measure of how sure it is, and its result depends on hand-set steps. Chat's is sounder, and was the starting point, but it scores evidence about the world: its ladder of evidence types does not fit arguments about wording, a critique that failed still lowers its parent a little, and it has no interval with which to decide a replacement. Chat was not to change, so the new module stands beside it.

The July review recommended having one mechanism, *or stating the difference loudly*. This is the second option. One mechanism remains the better end.

### Against the July papers

| They asked for | Here |
|---|---|
| Severity as a quantity of its own | **Followed** |
| Marking examined apart from unexamined | **Followed**: words, amount of testing, waiting count |
| No collapse, no certainty | **Followed** |
| Discount for few evaluators | **Followed** |
| Versioned, re-scorable AI verdicts; author wins when the AI is unsure | **Followed** |
| DF-QuAD with noisy-OR | **Departed**: adding Beta evidence keeps an interval, which a replacement needs |
| A ladder of evidence types | **Departed**: section 4 |
| Discredited support counts against | **Departed**: section 5 |
| Discount for arguments that repeat each other | **Followed in v2**, by the synth method |
| Rater reliability (Dawid and Skene), priors learned from data | **Not yet**: too little data in a group of 5 to 20 |
| Ranking by the lower bound | **Not yet**: ranking is by RS; certainty enters at the replacement instead |
| Choosing who examines what | **Not yet**: there is only a list of what waits for you |

## 9. Known limits, and what would show it wrong

1. **Weak critiques add up.** Ten different weak critiques (severity 0.25), each rejected by two people, take C from 0.50 to 0.81. Repeats of one point count once since [v2](./beta-evidence-v2.md), but easy critiques can still be written in order to be rejected.
2. **An untested current text is hard to replace.** Its interval is wide, so "clearly better" is hard to reach: one survived critique (severity 0.4, three examiners) gives a probability of 0.65, three give 0.81, five give 0.88, still under 0.9. The current text usually has to be tested too. That may be right, or too strict. The 0.9 is kept, and the screen says when the current wording was hardly tested.
3. **The leader is chosen by RS, the certainty is of C alone.** A wording can be clearly better tested and lead by a hair in what people want.
4. **Votes are taken as independent.** In a small group they are not; the true intervals are wider.
5. **A few people acting together can decide validity.** Anonymity and the own-argument rule help only a little.
6. **Force and severity come from one AI model.** They are versioned and stored, not calibrated. In the scenario, changing one deep argument from (0.4 / 0.2) to (0.9 / 0.5) moved C by less than 0.01; near the top of the tree the effect is larger.
7. **The thresholds are judgments** (0.35, 0.6, 0.45, 0.9, 7 days, W = 4), not findings.
8. **A very vague wording is hard to criticise**, and is not yet marked as such.

**It would be shown wrong if**, on a real document: wordings marked *holding up* are later withdrawn for a fault that had been raised and rejected; experts asked blind rank wordings differently from C; rankings turn over when W or the thresholds move a little; or groups learn to raise C by writing weak critiques.

Not covered, on purpose: the probability that something will happen. It would be a separate quantity, not part of C.

## 10. Questions, parts and consequences

Built on the [recursive statement model](./recursive-statement-model-en.md). E, C and the replacement rule are unchanged, except where said.

- **Question.** Moves nothing and holds up nothing. The asker may turn an unanswered one into a critique.
- **Answer.** On a wording: a new wording that joins answer and sentence, written by a person from an AI draft; the answer is one of its parts. On an argument: its author's new version, which starts untested.
- **Old critiques, asked again.** A wording that improves another receives copies of the critiques that stand or wait. A copy moves nothing until examined, and holds up replacement. "Still applies" is a standing critique. "Not any more" is a survived critique at half severity, because the text was rewritten to pass it. Whoever proposed the new wording does not examine it; its critic may withdraw the copy.
- **Part (premise).** A mark: blocked when a needed part stands at 0.2 or less. Its votes are shared by every wording that has it. Whoever proposed the wording does not judge its parts.
- **Consequence.** A map beside the sentence. Moves nothing.
- The same words cannot be proposed twice on one paragraph.

## 11. Where it lives

| What | Where |
|---|---|
| The model, and its agreed test values | `packages/evidence/src/betaEvidence.ts`, `betaDistribution.ts`, `__tests__/betaEvidence.test.ts` |
| AI force and severity | `functions/src/researchMode/argumentScorer.ts` |
| From stored votes to scores | `functions/src/researchMode/scoreTree.ts` |
| Carried critiques, parts, drafts | `packages/shared-types/src/models/researchMode/carriedCritique.ts`, `partStanding.ts`, `researchDraft.ts`, `functions/src/researchMode/draftTexts.ts` |
| Replacement | `functions/src/researchMode/replacement.ts`, `packages/shared-types/src/models/researchMode/researchReplacement.ts` |
| Words and marks | `apps/sign/src/lib/researchMode/view.ts` |
| The ten-step scenario, end to end | `apps/sign/scripts/research-mode-e2e.mjs` |
| Screens, labels and decisions | [`docs/ia/sign-research-mode.md`](../ia/sign-research-mode.md) |

## References

- Yaron, T. (2026). *On Deliberation*. Chapters 3 and 6.
- Popper, K. (1959/2002). *The Logic of Scientific Discovery*.
- Mayo, D. (2018). *Statistical Inference as Severe Testing*.
- Gelman, A., & Shalizi, C. (2013). Philosophy and the practice of Bayesian statistics.
- The fuller list is in the [literature review](./popper-bayesian-ideal-system-literature-review.md).

## Added 2026-12-04 (IA spec, section 18)

- **"This answers me".** The critic of a carried critique accepts the new text. If the critique stood on the earlier text, it stays and counts as one vote that it does not apply (at the carried half severity), so the new text passed a test. Otherwise it leaves. Nobody accepts their own text, and others' votes still count beside it.
- **Question about the whole document.** Its answers are scored like wordings; none is a text, so nothing is replaced.
- **A later critique.** Once it stands on a wording, it is asked on the wordings that improve it too (`carryToImproved.ts`).
- **Remarks about the process** have no score and no votes.
- No formula changed: the model is still `beta-evidence-v2`.
