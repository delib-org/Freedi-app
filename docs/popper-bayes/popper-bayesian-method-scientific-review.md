> **Note (2026-12-04).** Written in July 2026, before the Sign mechanism existed. Restored unchanged from the git tag `archive/docs/popper-bayesian-papers`. For what was built in Sign, and where it follows or departs from this paper, see [`sign-research-mode-mechanism.md`](./sign-research-mode-mechanism.md).

---

# A Scientific Review of the Popperian–Bayesian Method in the Freedi Platform

*Internal review paper — corroboration scoring as implemented in the WizCol/Freedi codebase, read against the theoretical framework of Tal Yaron, *On Deliberation* (2026).*

**Status:** Working review, offered in the same spirit as the book it examines — as a set of testable claims about an artifact under test, not a verdict.

---

## Abstract

The Freedi platform operationalizes a "Popperian–Bayesian" epistemology for collective deliberation: candidate solutions enter a deliberation as *conjectures* in Popper's sense, are exposed to attempted refutation, and accrue a running degree of *corroboration* whose confidence is weighted by the quantity and quality of evidence in a broadly Bayesian manner. This review does three things. First, it reconstructs the theoretical claim the code is meant to discharge, drawing on Chapters 3, 6, and 7 of *On Deliberation*. Second, it documents and formally analyzes the two independent scoring engines that currently implement the idea in the repository: an ad-hoc **asymmetric multiplicative updater** ("Popper–Hebbian," main app) and a **principled recursive scorer** combining Bayesian shrinkage, noisy-OR aggregation, and DF-QuAD argumentation semantics (`@freedi/evidence`, chat app). Third, it evaluates how faithfully each engine realizes the Popperian and the Bayesian halves of the stated program, identifies where the mathematics diverges from the philosophy, and flags concrete risks — chief among them that the two engines share a vocabulary but not a formula, and that both delegate the sign and strength of evidence to a large language model. The review closes with recommendations aimed at making the corroboration metric itself an object that can be refuted and revised — the standard the framework sets for every other claim.

---

## 1. The theoretical claim

The book states the target with unusual precision, which makes the implementation reviewable against it. Three passages fix the meaning of "Popperian–Bayesian."

**The shared language (Ch. 3).** The unit of deliberation is not the worldview but the *claim* — "a regularity small enough to be tested." Each claim "is exposed to attempts at refutation, and carries, at any moment, a degree of corroboration — the record of the tests it has so far survived. Confidence in a claim rises and falls with the evidence, rather than collapsing at the first counter-example or surviving every counter-example untouched." The name is given explicitly: the approach "is Popperian in that it treats theories as falsifiable and subject to revision when they fail" and "Bayesian in that the community's confidence in a theory rises and falls with the evidence, rather than collapsing on the first counter-example."

**The division of labour (Ch. 6).** The corroboration level is described as the most fully realized of the three evaluation levels (corroboration, return-on-investment, values-fit). The book states the mechanism directly:

> "Two epistemologies divide the work here... The Popperian half decides which ideas survive: a claim is never proven, but criticism withstood earns it corroboration, and a claim that offers nothing to criticise is not strong but empty. The Bayesian half decides how much belief the evidence so far justifies, and it guards the measure against a failure that pure voting invites: an agreement score contributed by three evaluators is not entitled to the weight of the same score contributed by three hundred, so the confidence attached to a score is deliberately discounted while the sample is small and climbs, with diminishing returns, as participation grows."

Two design commitments fall out of this that the code must honour to be faithful:

1. **Asymmetry / non-collapse.** Corroboration must never become proof (no score reaches certainty), and refutation must bite without a single counter-example annihilating a well-corroborated claim.
2. **Confidence discounting by sample size.** A score from few evaluators must count for less than the same score from many, with *diminishing returns* as `N` grows.

**The exploration layer (Ch. 7).** Distinct from scoring, the attention-allocation system that decides *which* proposals get evaluated uses "a measured dose of randomness — a technique borrowed from the statistics of sequential experiments" — identified in the notes as **Thompson sampling** (Thompson, 1933). This is a genuinely Bayesian sequential-experiment device, and it is worth separating cleanly from the corroboration score, because it is the one place the system's "Bayesian" label is unambiguously earned in the technical sense.

The philosophical lineage is stated in the notes: Popper's *Logic of Scientific Discovery* (1959/2002) and *Conjectures and Refutations* (1963) for the falsification/corroboration side; Howson & Urbach's *Scientific Reasoning: The Bayesian Approach* (2006) for the confirmation side.

---

## 2. What is actually in the code

The repository contains **two independently-designed scoring engines that both self-describe as "Popperian–Bayesian," plus an LLM assist layer.** They share vocabulary — *conjecture, corroboration, falsification, prior* — but not mathematics. This is the single most important empirical finding of this review and structures everything below.

| | **Engine A — "Popper–Hebbian"** | **Engine B — `@freedi/evidence`** |
|---|---|---|
| Location | `functions/src/helpers/consensusValidCalculator.ts`, `fn_popperHebbian_*` | `packages/evidence/`, `functions/src/chat/` |
| Consumed by | Main React app (statement/option UI) | Chat app (`apps/chat`) |
| Core method | Asymmetric multiplicative/additive update over an evidence stream | Recursive Bayesian shrinkage → noisy-OR → DF-QuAD, scored bottom-up over the argument tree |
| Prior | 0.6 ("benefit of the doubt") | 0.5 (neutral), per-node overridable from evidence taxonomy |
| "Bayesian" component | Laplace/add-α smoothing of helpfulness votes | κ = N/(N+k) shrinkage estimator |
| Structure | Flat: one score per proposal, updated per evidence post | Recursive: argument tree, evidence can attack/support evidence |
| Provenance of the math | Hand-tuned constants (0.7 / 0.15 / 0.6) | Formal argumentation literature (DF-QuAD; noisy-OR from Bayesian networks) |
| Test coverage | `consensusCalculation.test.ts` | `corroboration.test.ts`, containment/convergence/taxonomy tests |

Both are driven by Firestore triggers, and both obtain the **sign and strength of each piece of evidence from Google Gemini**, not from a structured user act.

### 2.1 Engine A — the Popper–Hebbian multiplicative updater

The heart is `updateHebbianScore()` in `consensusValidCalculator.ts:73`. A proposal holds a score `s ∈ [0.05, 0.95]`, initialized at a prior of 0.6. Each piece of evidence carries an AI-assigned `corroborationScore ∈ [0,1]` (0 = falsifies, 0.5 = neutral, 1 = corroborates) and a credibility `weight`. The update is deliberately **asymmetric**:

*Falsification (`corroborationScore < 0.5`) — multiplicative damage:*
```
falsificationStrength = (0.5 − corroborationScore) · 2      // ∈ (0,1]
damage                = falsificationStrength · 0.7 · weight
s_new                 = s · (1 − damage)                    // compounding
```

*Corroboration (`corroborationScore > 0.5`) — additive, diminishing, resistance-damped:*
```
corroborationStrength = (corroborationScore − 0.5) · 2
headroom              = 0.95 − s
resistanceFactor      = 1 − 0.6·(1 − s)
boost                 = corroborationStrength · 0.15 · weight · headroom · resistanceFactor
s_new                 = s + boost
```
then clamped to `[FLOOR = 0.05, CEILING = 0.95]`.

The config (`consensusValidCalculator.ts:19`) encodes the asymmetry as a stated design property: `FALSIFICATION_STRENGTH = 0.7` versus `CORROBORATION_STRENGTH = 0.15` — a ~4.7:1 penalty-to-reward ratio, with the code comment "Asymmetric: Easier to falsify than corroborate (Popperian)."

**Evidence weight (`fn_popperHebbian_onVote.ts:33`).** Weight combines a *type prior* (`data 1.0, testimony 0.7, argument 0.4, anecdote 0.2, fallacy 0.1`) with a **Laplace-smoothed** helpfulness ratio using an optimistic 3:1 virtual-vote prior:
```
smoothedHelpful    = helpfulCount    + 2·0.75
smoothedNotHelpful = notHelpfulCount + 2·0.25
voteCredibility    = helpfulRatio·2 − 1          // ∈ [−1, +1]
finalWeight        = baseWeight · voteCredibility // ∈ [−baseWeight, +baseWeight]
```
The design property here is notable and defensible: **low-credibility supporting evidence receives a negative weight**, so bad evidence *hurts* the position it was meant to help — a real Popperian touch (a poor defence is itself informative).

Downstream, `calculateConsensusValid()` (`:163`) blends the Hebbian score 50/50 with a sigmoid-normalized raw voting consensus, and `determineStatus()` (`:199`) buckets the result into `looking-good ≥ 0.6`, `needs-fixing ≤ 0.4`, `under-discussion` otherwise. AI triage (`fn_popperHebbian_onEvidencePost.ts`) classifies evidence type and corroboration score; a separate assist layer (`analyzeFalsifiability`, `refineIdea`, `improveProposal`) implements the Popperian *idea-refinement* loop — pushing authors toward testable, falsifiable formulations — without touching the score.

### 2.2 Engine B — the recursive corroboration scorer

`packages/evidence/src/corroboration.ts` is a pure, side-effect-free module whose own header calls it "the recursive Popperian–Bayesian corroboration scorer." It scores an *argument tree* — evidence can support or attack a claim, and evidence can itself be supported or attacked — bottom-up, in four stages.

**Stage 1 — Bayesian shrinkage (`baseCredibility`, `:62`).** Direct votes are shrunk toward a per-node prior:
```
p0eff = c·p0 + (1−c)·0.5                 // low confidence pulls prior to neutral
κ     = N / (N + k),   k = 4             // monotone in N, diminishing returns
C_base = κ·vote + (1−κ)·p0eff
```
This is the textbook conjugate-prior shrinkage estimator (a Beta–Binomial posterior mean with pseudocount `k`), and it is the component that most literally discharges the book's demand that "confidence attached to a score is deliberately discounted while the sample is small and climbs, with diminishing returns, as participation grows." Here `κ = N/(N+k)` **is** that diminishing-returns curve.

**Stage 2 — noisy-OR sibling aggregation (`scoreNode`, `:88`).** Independent supporters combine so that each additional supporter closes part of the remaining gap to 1, and attackers likewise:
```
S = 1 − Π_supporters(1 − wᵢ·Cᵢ)
A = 1 − Π_attackers (1 − wⱼ·Cⱼ)
```
where `wᵢ = effectiveWeight` is an **independence discount** (§2.3). Noisy-OR is the standard Bayesian-network operator for "any one of several independent causes suffices," and its use here means redundant evidence cannot simply be stacked.

**Stage 3 — DF-QuAD combination (`dfQuad`, `:79`).**
```
C = S ≥ A  ?  v0 + (1−v0)·(S−A)  :  v0·(1 − (A−S))
```
This is the Discontinuity-Free Quantitative Argumentation Debate semantics (Rago et al., 2016): a base score is pushed toward 1 by net support and toward 0 by net attack, monotonically and within `[0,1]`. This is the component that most cleanly encodes the **non-collapse** requirement — no single attacker drives the score to 0; it moves the score by a bounded fraction of the distance to the floor.

**Stage 4 — bottom-up recursion.** Leaves are scored first; each parent's `C` folds in its children's. `recomputeAncestors.ts` walks `O(depth)` from an edited node up to the enclosing option, denormalizing `corroborationScore` onto statements and a `convergenceIndex` (`convergence.ts`: `C(1)·(C(1)−C(2))`, "a strong leader that is also clearly ahead") onto questions.

### 2.3 Supporting machinery in Engine B

- **Evidence taxonomy (`taxonomy.ts`, `tax-2026-06-07`)** maps evidence classes to prior strengths: `anecdote 0.1 → case-series 0.25 → expert-opinion 0.4 → observational 0.55 → experiment/RCT 0.75 → systematic-review 0.9 → formal-argument 0.95`. This is a legible, versioned evidence hierarchy — closer to an evidence-based-medicine "levels of evidence" pyramid than to anything hand-tuned.
- **Independence estimator (`embeddingCluster.ts`)**: `effectiveWeight = 1 − max cosine-similarity(candidate, siblings)`, so near-duplicate evidence is discounted before it multiplies through the noisy-OR. The module's own comment flags it as "brittle by design… an open problem," which is the correct posture.
- **The AI scorer (`scorerV1.ts`, `scorer-v1-gemini-tax-2026-06-07`)** classifies each reply as corroborate/falsify/neutral + evidence class + confidence, and — crucially — applies an **authority rule**: when `confidence < 0.5`, the user's explicit pill (strengthen/critique) overrides the model's direction. Verdicts are versioned and retain raw features for offline re-scoring.

---

## 3. Evaluation: does the code discharge the philosophy?

I assess each engine against the two commitments the book makes explicit (§1): **asymmetry / non-collapse** and **confidence discounting with diminishing returns**, plus the broader question of whether "Popperian" and "Bayesian" are used in senses the literature would recognize.

### 3.1 The Popperian half

Both engines honour the *procedural* core of Popper faithfully. A candidate genuinely enters as a conjecture; scrutiny it survives raises its standing; nothing is ever "proven." Engine A's `CEILING = 0.95` and Engine B's DF-QuAD bound both enforce *corroboration ≠ proof* structurally — a well-formed reading of Popper, and a better one than most deliberation platforms, which quietly treat a high vote count as truth.

Three finer points:

- **Falsification asymmetry.** Engine A makes the asymmetry a hard, tunable constant (0.7 vs 0.15). This is philosophically on-brand but *quantitatively arbitrary*: nothing in Popper fixes the ratio at 4.7:1, and the multiplicative form means two moderate refutations can compound to erase the effect of many corroborations — arguably *too* eager to falsify. Engine B has no single asymmetry knob; its asymmetry emerges from the DF-QuAD geometry and is milder and better-behaved.
- **"A claim that offers nothing to criticise is not strong but empty."** Neither engine fully operationalizes this. A proposal that simply attracts no evidence sits inertly at its prior (0.6 in A, 0.5 in B) — indistinguishable from one that survived scrutiny at the same level. The book's own standard ("empty") suggests unfalsified-because-unexamined should be *marked*, not scored neutrally. This is a genuine gap, and Engine A's `under-discussion` band only partly covers it.
- **The refinement loop** (`analyzeFalsifiability`, `refineIdea`) is the most literally Popperian artifact in the repository: it explicitly pushes authors toward statements with identifiable "success/failure criteria." It is also the least connected to the score — falsifiability is coached but not (yet) rewarded in the metric.

### 3.2 The Bayesian half

Here the two engines diverge sharply, and the label deserves scrutiny.

- **Engine B is Bayesian in the technical sense.** `κ = N/(N+k)` is a conjugate-prior shrinkage/posterior-mean estimator; the confidence-firmness blend (`p0eff`) is a coherent treatment of an uncertain prior; noisy-OR is a Bayesian-network operator. It delivers exactly the "discounted while small, diminishing returns as N grows" curve the book promises. This engine earns the word.
- **Engine A is "Bayesian" only loosely.** Its lone probabilistic element is Laplace add-α smoothing of helpfulness votes (`fn_popperHebbian_onVote.ts`) plus a fixed starting prior of 0.6. The main `updateHebbianScore` recursion is **not** a Bayesian update — it is a Hebbian-style reinforcement rule (hence the internal name), and its constants are not posterior quantities. It behaves *plausibly* like confidence tracking, but calling it Bayesian overstates it. Notably, Engine A's confidence discounting is weaker than the book's stated commitment: the per-evidence `weight` scales an update's magnitude, but there is no explicit sample-size term that makes "three evaluators" count for less than "three hundred" the way `κ` does in Engine B.
- **The genuinely Bayesian sequential-experiment device — Thompson sampling — lives in the *attention* layer, not the score.** It is correctly cited and correctly applied (exploration of under-seen, near-threshold proposals). It is worth stating plainly in any external write-up that the platform's strongest Bayesian credential is in *sampling which conjectures to test*, which is exactly where a Popperian would want its experimental-design rigour.

### 3.3 Verdict on faithfulness

- **Engine B** is a faithful, literature-grounded realization of the book's Popperian–Bayesian corroboration level. If the book's Chapter 6 description were to be defended in a technical paper, Engine B is the reference implementation; Engine A is a prototype.
- **Engine A** is faithful to the *spirit* (conjecture, asymmetric falsification, benefit-of-the-doubt prior, bad-evidence-hurts) but not to the *letter* of the Bayesian commitment, and its constants are unvalidated.

---

## 4. Risks and discrepancies

1. **Two engines, one name.** The most serious issue is architectural, not mathematical: two different formulas both ship as "Popperian–Bayesian corroboration," producing scores on the same nominal `[0,1]` scale that are **not comparable** (different priors, different update laws, different structure). Any cross-app claim, dashboard, or research result that treats a "corroboration score" as one quantity is mixing two measurements.
2. **Two conflicting `PopperHebbianScore` schemas.** A legacy shape (`src/models/popperHebbian/ScoreModels.ts`: `totalScore + corroborationLevel`) coexists with the current one (`packages/shared-types/.../popperTypes.ts`: `hebbianScore`). `calculateConsensusValid` reads `hebbianScore ?? corroborationLevel ?? 0.6`, silently blending schema generations. This is a live migration hazard and a source of scores that are prior-defaults masquerading as measurements.
3. **LLM as the load-bearing sensor.** In both engines the *sign and strength* of every piece of evidence comes from Gemini (`classifyCorroborationScore`, `evidenceScorerV1`). The entire epistemic apparatus therefore inherits the calibration, drift, and prompt-sensitivity of a black-box model. Engine B mitigates this well — versioned verdicts, retained raw features for offline re-scoring, and a confidence-gated authority rule that hands direction back to the user when the model is unsure. Engine A does not: a misclassification flows straight into a compounding multiplicative update with no user override and no audit trail. This is the highest-leverage robustness gap in the codebase.
4. **Unvalidated constants (Engine A).** `0.7 / 0.15 / 0.6 / 0.05 / 0.95` are asserted, not derived or fit. The book itself sets the standard — proposals are "hypotheses that can be tested" — and by that standard these constants are currently unfalsified conjectures inside a tool built to falsify conjectures.
5. **Strategic manipulability.** Engine A's helpfulness-vote weighting is a second voting surface and is gameable (coordinated "helpful"/"not-helpful" brigading moves evidence weight, which moves the score). Engine B's independence discount is a partial defence for duplicate *content* but not for coordinated *voting*; its own comments concede the point. The book acknowledges "robustness under strategic voting" as an open question (Ch. 9, n. 24); the code confirms it is open.
6. **The "empty claim" blind spot (§3.1).** Neutral-because-unexamined and neutral-because-balanced are not distinguished in the score, which the book's own criterion says they should be.

---

## 5. Relation to the literature

The framework sits at a well-populated but rarely-combined intersection.

- **Popper (1959/2002; 1963)** supplies conjecture/refutation/corroboration. The implementation's insistence that corroboration never reaches certainty is a correct reading; its quantification of corroboration goes beyond anything Popper endorsed (Popper was famously sceptical of *numerical* corroboration), so the "Bayesian" graft is doing real work Popper himself resisted — a tension the book half-acknowledges and the code inherits.
- **Bayesian confirmation (Howson & Urbach, 2006).** Engine B's shrinkage estimator is squarely in this tradition; Engine A is at best adjacent.
- **Formal/computational argumentation.** Engine B's DF-QuAD (Rago, Toni, et al., 2016) and its tree-structured attack/support graph connect the platform to *gradual argumentation semantics* — a literature the book does not cite but which provides the strongest external validation for Engine B's design, and the most natural venue for testing it.
- **Bayesian networks.** The noisy-OR operator is standard (Pearl, 1988); using it for evidence aggregation is principled and gives the independence discount a clear semantics.
- **Sequential experimentation.** Thompson sampling (Thompson, 1933) for attention allocation is textbook multi-armed-bandit practice and is the platform's cleanest technical-Bayesian claim.
- **Evidence hierarchies.** Engine B's taxonomy mirrors evidence-based-medicine "levels of evidence," importing an external, defensible prior structure rather than inventing one.

The novel contribution is not any single component but the *composition*: a deliberation system that treats each proposal as a falsifiable claim, scores it by structured argumentation semantics, discounts confidence by evidence weight, and allocates scarce human attention by a bandit rule — the whole assembled to surface solutions that are, in the book's phrase, "both battle-tested and statistically trustworthy."

---

## 6. Recommendations

Aimed at making the corroboration metric itself testable and revisable — the standard the framework demands of everything else.

1. **Unify on Engine B, or state the difference loudly.** Either converge both apps on the `@freedi/evidence` scorer, or rename Engine A (e.g. "Hebbian consensus signal") so the shared "Popperian–Bayesian corroboration" label denotes one measurement. Resolve the dual `PopperHebbianScore` schema before it corrupts stored history.
2. **Harden the LLM seam in Engine A** to Engine B's standard: version verdicts, retain raw features, add a confidence-gated user-override on evidence direction, and log an audit trail for every score-moving classification.
3. **Calibrate, don't assert, Engine A's constants.** Fit `FALSIFICATION_STRENGTH`, `CORROBORATION_STRENGTH`, and `RECOVERY_RESISTANCE` against a labelled corpus where ground-truth "should-survive / should-fall" is known, and publish the sensitivity of rankings to these constants. Report where the ranking is robust and where it is knife-edge.
4. **Make the metric falsifiable end-to-end.** Define an offline benchmark: seeded deliberations with known-good and known-bad proposals, and a target that the surviving field's quality ratchets upward. This turns "the deliberation is cumulative" from a claim into a measured result.
5. **Represent the "empty claim."** Add an explicit *examination* dimension (how much genuine attempted refutation a claim has actually faced) alongside the corroboration value, so unexamined-neutral is visibly distinct from survived-scrutiny-neutral.
6. **Adversarial evaluation of strategic voting** on both the evaluation and the helpfulness-vote surfaces, as a standing test — the book names this as open, and the code should be the instrument that closes or bounds it.

---

## 7. Conclusion

The Freedi platform's Popperian–Bayesian method is a serious and, in `@freedi/evidence`, a technically credible attempt to give a deliberation system an epistemology rather than a mere vote counter. Its strongest form — Engine B's recursive shrinkage/noisy-OR/DF-QuAD scorer, paired with Thompson-sampled attention — is a faithful realization of the book's Chapter 6 program and connects cleanly to the argumentation and Bayesian-network literatures the book does not cite but could. Its weaker form — Engine A's hand-tuned multiplicative updater — captures the Popperian *spirit* (asymmetric falsification, benefit-of-the-doubt priors, self-damaging bad evidence) while overstating its Bayesian credentials and resting on unvalidated constants and an unguarded LLM sensor.

The method's central intellectual bet — that Popper's *survival under criticism* and Bayes's *confidence calibrated to evidence* correct each other's failures, so that "pure aggregation rewards popularity" and "pure criticism reports what survived but not how far to trust the crowd's reading of it" are both avoided — is sound, and the code demonstrates it is buildable. What remains is to hold the artifact to its own standard: to treat the corroboration score not as a settled instrument but as the conjecture it is, and to expose it to exactly the calibration, adversarial testing, and refutation the platform asks of every claim that passes through it.

---

## References

- Howson, C., & Urbach, P. (2006). *Scientific reasoning: The Bayesian approach* (3rd ed.). Open Court.
- Pearl, J. (1988). *Probabilistic reasoning in intelligent systems*. Morgan Kaufmann. [noisy-OR]
- Popper, K. R. (1963). *Conjectures and refutations: The growth of scientific knowledge*. Routledge & Kegan Paul.
- Popper, K. R. (2002). *The logic of scientific discovery*. Routledge. (Original work published 1959)
- Rago, A., Toni, F., Aurisicchio, M., & Baroni, P. (2016). Discontinuity-free decision support with quantitative argumentation debates (DF-QuAD). *KR 2016*.
- Thompson, W. R. (1933). On the likelihood that one unknown probability exceeds another in view of the evidence of two samples. *Biometrika, 25*(3–4), 285–294.
- Yaron, T. (2026). *On Deliberation.* WizCol/Freedi Project. [Chapters 3, 6, 7]

---

### Appendix — source map

**Engine A (main app):**
`functions/src/helpers/consensusValidCalculator.ts` · `functions/src/fn_popperHebbian_onVote.ts` · `functions/src/fn_popperHebbian_onEvidencePost.ts` · `packages/shared-types/src/models/popper/popperTypes.ts` · assist: `fn_popperHebbian_analyzeFalsifiability.ts`, `fn_popperHebbian_refineIdea.ts`, `fn_popperHebbian_improveProposal.ts` · UI: `src/view/pages/statement/components/popperHebbian/` · docs: `docs/papers/popper-hebbian-complete-guide.md`, `functions/POPPER_HEBBIAN_WEIGHT_UPDATE.md`

**Engine B (chat app):**
`packages/evidence/src/corroboration.ts` · `taxonomy.ts` · `types.ts` · `convergence.ts` · `aggregates.ts` · `containment.ts` · `independence/embeddingCluster.ts` · `functions/src/chat/scorerV1.ts` · `functions/src/chat/recomputeAncestors.ts` · triggers `fn_onChatStatementCreated.ts`, `fn_onChatEvaluationCreated.ts`, `fn_rescoreStatement.ts` · UI: `apps/chat/src/lib/components/CorroborationBar.svelte`

**Tests:** `packages/evidence/src/__tests__/corroboration.test.ts` · `packages/shared-types/src/__tests__/consensusCalculation.test.ts`
