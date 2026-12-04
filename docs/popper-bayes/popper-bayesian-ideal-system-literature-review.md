> **Note (2026-12-04).** Written in July 2026, before the Sign mechanism existed. Restored unchanged from the git tag `archive/docs/popper-bayesian-papers`. For what was built in Sign, and where it follows or departs from this paper, see [`sign-research-mode-mechanism.md`](./sign-research-mode-mechanism.md).

---

# The Proposed Popperian–Bayesian Corroboration System: A Literature Review

*A survey of the state of the art bearing on the design of a single corroboration-scoring engine for the WizCol/Freedi platform, read against Tal Yaron, *On Deliberation* (2026). This document specifies the **proposed** system — what an ideal Popperian–Bayesian corroboration engine should be — and grounds each design choice in the relevant literature and in the requirements the book imposes.*

**Status:** Working design review. Offered, like the book, as a testable synthesis rather than a settled result.

---

## 1. Purpose and scope

This review asks a single question: **what does the literature say an ideal corroboration engine for deliberation looks like, and which design does the book actually call for?** It answers by (a) extracting from *On Deliberation* the requirements the engine must satisfy, tied to specific chapters (§2); (b) surveying the relevant literatures component by component, each mapped back to the book (§3); and (c) synthesizing the proposed architecture, with reasons (§4). §5 gives a consolidated requirement → chapter → literature → design table.

The system's job is narrow and precise: it is the **corroboration level** of the book's three-level evaluation (corroboration, return-on-investment, values-fit; Ch. 6). It answers, for each candidate claim in a deliberation, the single question the book's individual decider asks of every forecast — *can this be trusted?* (Ch. 4) — aggregated across the group.

---

## 2. The requirements the book imposes (a spec, by chapter)

The book is unusually specific about what the corroboration level must do, which lets us treat it as a requirements document.

- **R1 — The unit is a testable claim, held in a network (Ch. 3, "Agreeing on How the World Works").** Deliberation happens over claims "small enough to be tested," assembled into a *Social Object Network* — "a network of claims, each with its own standing." The engine must score a **graph of interlinked claims**, not isolated proposals.
- **R2 — Falsifiability as an entry condition (Ch. 3, Ch. 6).** A candidate enters "as a conjecture in Popper's sense"; "a claim that offers nothing to criticise is not strong but empty." The engine must reward *survival under attempted refutation*, and must distinguish examined from unexamined claims.
- **R3 — Two epistemologies, combined (Ch. 6, "What Makes a Decision Good").** "The Popperian half decides which ideas survive… The Bayesian half decides how much belief the evidence so far justifies." Neither alone: "pure aggregation rewards popularity… pure criticism reports what survived but not how far to trust the crowd's reading of it."
- **R4 — Corroboration is not proof; no collapse (Ch. 3, Ch. 6).** Confidence must "rise and fall with the evidence, rather than collapsing at the first counter-example or surviving every counter-example untouched." The score must be bounded away from certainty and robust to single counter-examples.
- **R5 — Confidence discounted by sample size, with diminishing returns (Ch. 6).** "An agreement score contributed by three evaluators is not entitled to the weight of the same score contributed by three hundred… deliberately discounted while the sample is small and climbs, with diminishing returns, as participation grows."
- **R6 — Evidence weighted by credibility/type (Ch. 6, Ch. 9).** "The evidence is weighted by its credibility." Different kinds of evidence carry different prior strength.
- **R7 — Aggregation of individual judgments (Ch. 4, Ch. 5).** The single mind's three questions — *can this be trusted? what does it cost against what it returns? how well does it fit what I care about?* (Ch. 4) — are run by each member, and "a group decision is the coordination and aggregation of individual judgments" (Ch. 5). The engine is the aggregation layer for the *trust/corroboration* question.
- **R8 — Scarce attention, actively allocated (Ch. 7, "The Infinity of Solutions").** The solution space is effectively infinite; the system must steer evaluators toward under-seen, near-threshold, and newly-arrived proposals, with "a measured dose of randomness… borrowed from the statistics of sequential experiments" (Thompson sampling), retire proposals once their standing is reliable, and show evaluators diverse (non-duplicate) proposals.
- **R9 — Recursion over sub-questions (Ch. 9, "On the Practice of Grounded Selection").** A question spawns sub-questions "with no floor"; each unit closes with "a ranked set of proposals" summarized upward. The engine must compose bottom-up over an arbitrarily deep tree.
- **R10 — Robustness to strategic voting (Ch. 9, n. 24).** Named explicitly as an open question: "its robustness under strategic voting, its behaviour across evolving pools of participants."
- **R11 — Testable and revisable (Ch. 12, "An Invitation"; Preface).** The whole framework is "offered for testing"; every proposal is a hypothesis "many of which will be refuted." The engine — its parameters and outputs — must itself be falsifiable, versioned, and auditable.

These eleven requirements are the yardstick for §3 and §4.

---

## 3. The literatures

Each subsection surveys the governing literature for one or more requirements and states the design choice it implies for the proposed system.

### 3.1 Foundations: reconciling Popperian corroboration with Bayesian confirmation (R2–R4; Ch. 3, 6)

The book's central move — to fuse falsification with degree-of-belief — sits on a genuine and unresolved philosophical fault line, and the system must take a considered position on it.

Popper (1959/2002; 1963) held that theories are corroborated by surviving severe tests, and was emphatic that **corroboration is *not* a probability** and *not* a Bayesian degree of belief; he rejected inductive probability outright. The Popper–Miller argument (1983) purports to show that no probabilistic measure can capture genuine inductive support. Against this, the Bayesian confirmation-theory tradition (Howson & Urbach, 2006 — the book's cited source; Fitelson, 2001; Sprenger & Hartmann, 2019, *Bayesian Philosophy of Science*) treats confidence as a probability updated by evidence, and is widely regarded as closer to actual scientific practice.

Crucially, the two are **reconcilable in practice even if not in principle**, and a substantial modern literature does the reconciling:

- **Severity / error-statistics** (Mayo, 1996, *Error and the Growth of Experimental Knowledge*; Mayo, 2018, *Statistical Inference as Severe Testing*) reconstructs Popperian corroboration as *passing a severe test* — a claim earns standing to the degree that it would very probably have failed had it been false. This is the most rigorous formalization of "survival under attempted refutation" (R2) and gives a principled, non-arbitrary asymmetry between falsification and corroboration (R4).
- **Falsificationist Bayes** (Gelman & Shalizi, 2013, "Philosophy and the practice of Bayesian statistics") argues that real Bayesian work is hypothetico-deductive: models are provisionally held and *subjected to refutation* via posterior predictive checks. This is exactly the book's picture — Bayesian bookkeeping wrapped around a Popperian test-and-discard loop — and it dissolves the apparent contradiction at the level the platform operates.

**Design choice.** The book's "two halves" (R3) are best formalized by treating the Bayesian number as **calibrated confidence in a claim that has survived severe testing**, not as a probability of truth. The engine therefore makes the *severity* of the tests a claim has faced a first-class quantity (not merely the net vote), and keeps confidence bounded away from 1 (R4).

### 3.2 Quantitative argumentation semantics — the structural core (R1, R2, R4, R9; Ch. 3, 6, 9)

The requirement to score a *network of claims that attack and support one another* (R1, R9) is the object of **computational argumentation**, the most directly applicable literature.

- **Bipolar and quantitative frameworks.** Cayrol & Lagasquie-Schiex (2005) introduced bipolar (support + attack) frameworks. These matured into **Quantitative Bipolar Argumentation Frameworks (QBAFs)**, where each argument carries a base score in [0,1] and a *gradual semantics* propagates strengths through the graph.
- **Gradual and ranking-based semantics.** Amgoud & Ben-Naim (2013, "Ranking-based semantics for argumentation frameworks"; 2016, postulates) established how to rank arguments by acceptability; Baroni, Rago & Toni (2018, "How many properties do we need for gradual argumentation?", AAAI; 2019) distilled the **axioms** an ideal semantics should satisfy: *anonymity, independence, directionality, monotonicity, reinforcement, resilience*, and *bounded/asymptotic behaviour*. These axioms are the closest thing the field has to a specification for R4 (non-collapse, monotone response to evidence).
- **DF-QuAD** (Rago, Toni, Aurisicchio & Baroni, 2016, KR) is a *discontinuity-free* quantitative semantics designed so that adding evidence moves scores smoothly and boundedly. It satisfies the core axioms above and is a principled, literature-endorsed choice for the propagation rule.
- **Continuity, convergence, and alternatives.** Potyka (2018, 2019) gave continuous/modular QBAF semantics and studied **convergence in cyclic graphs** — a known hard problem (Mossakowski & Neuhaus; Baroni et al.): most gradual semantics converge only under constraints. Since the book's SON is a *graph* (R1) that may contain cycles, the system must either enforce acyclicity structurally or adopt a convergence-safe semantics.

**Design choice.** The engine's backbone is a **QBAF with a gradual semantics that provably satisfies the Baroni–Rago–Toni axioms** (DF-QuAD is a valid instance), scored bottom-up over the claim tree (R9), with cycle-safety enforced structurally. This connects the platform to a live, well-axiomatized research programme.

### 3.3 Evidence aggregation and independence (R4, R6; Ch. 6)

When several pieces of evidence bear on the same claim, how should they combine, and how do we avoid double-counting correlated evidence?

- **Noisy-OR** (Pearl, 1988, *Probabilistic Reasoning in Intelligent Systems*) is the canonical Bayesian-network operator for "any one of several *independent* causes suffices": `S = 1 − Π(1 − wᵢCᵢ)`. It has the right shape for R4 — each additional independent supporter closes part of the remaining gap, so evidence accumulates with diminishing returns and never overshoots.
- **The independence problem.** Noisy-OR is sound only if contributions are independent. Bovens & Hartmann (2003, *Bayesian Epistemology*) show formally that correlated/dependent testimonies must be *discounted*, or confidence is systematically overstated — the coordinated-posting / echo-chamber failure mode.

**Design choice.** Use noisy-OR for sibling aggregation (R4-compatible, principled), with a **first-class independence discount** applied to each contribution — beginning with surface-text similarity and evolving toward source/author-level dependence modelling (Bovens & Hartmann's dependent-witness models). The independence estimator is treated as an improvable, contestable component.

### 3.4 Source reliability, testimony, and evidence hierarchies — the "weight" seam (R6; Ch. 3, 6, 9)

The book requires evidence to be "weighted by its credibility" (R6). Two literatures supply the principled weight.

- **Bayesian argumentation and testimony.** Hahn & Oaksford (2007, "The rationality of informal argumentation", *Psychological Review*) and Hahn, Harris & Corner (2009) provide a normative Bayesian account in which an argument's force is a function of *content strength × source reliability*, and in which classic "fallacies" (appeal to authority, slippery slope) are graded, not binary. Bovens & Hartmann (2003) formalize source reliability as a latent variable inferred jointly with the claim. This grounds the principle that a low-reliability source's testimony should move belief less — and that *discredited* evidence can count *against* the position it was offered for.
- **Evidence hierarchies.** A defensible prior structure for evidence type mirrors the **evidence-based-medicine levels of evidence** (Oxford CEBM; GRADE — Guyatt et al., 2008, *BMJ*): anecdote → case-series → expert-opinion → observational → experiment/RCT → systematic-review → formal-argument. Importing an external, documented prior structure makes base strength a contestable object rather than a hand-set number.
- **Rater reliability from data.** Where credibility comes from community votes on evidence, the mature approach is latent-reliability estimation: **Dawid & Skene (1979)** (EM over annotator confusion matrices), with Bayesian extensions (Raykar et al., 2010; Kim & Ghahramani, 2012, Bayesian Classifier Combination). These infer each rater's reliability jointly with the true label, dominating naïve vote-counting.

**Design choice.** Evidence weight = **taxonomy base-strength × inferred source reliability** (R6), with a Dawid–Skene-style estimator for rater credibility, a versioned EBM-style taxonomy for type priors, and a signed weight so that discredited supporting evidence lowers rather than raises a claim's standing.

### 3.5 Opinion aggregation and epistemic democracy — the "how much belief" seam (R5, R7; Ch. 4, 5, 6)

The Bayesian half aggregates many individual judgments into one confidence (R7). This is the province of **epistemic social choice**.

- **Condorcet jury theorem** (Condorcet, 1785; generalized by List & Goodin, 2001, "Epistemic democracy: generalizing the Condorcet jury theorem"; Dietrich & Spiekermann, 2013, on dropping independence) is the formal warrant for "more judgments → more reliable signal," and thus for R5's *climbing confidence with N*. Its assumptions (competence > ½, conditional independence) are demanding and are **exactly what deliberation strains** (deliberating voters are correlated) — which is why the raw vote must be reliability-weighted (§3.4) and independence-discounted (§3.3).
- **Weighted voting done right.** Baharad, Nitzan & Segal-Halevi (2022, "One person, one weight: when is weighted voting democratic?", *Social Choice and Welfare*) — cited in the book (Ch. 3, n. 10) — give the conditions under which competence-weighting remains democratic, directly relevant to weighting evaluators by demonstrated reliability without abandoning equality.
- **Epistemic democracy at large.** Estlund (2008, *Democratic Authority*); Landemore (2013, *Democratic Reason*) frame *why* an aggregation-plus-deliberation architecture can track a collective good — the normative backdrop for Chapters 5–6.
- **Delegation.** Where evaluators cannot judge everything (R8), liquid/proxy democracy (Kahng, Mackenzie & Procaccia, 2018, on when delegation helps or hurts) is the relevant literature for the book's "considered conclusions summarized upward" (R9).

**Design choice.** The confidence attached to an aggregate is a **reliability-weighted, independence-aware jury estimate** — not a bare average and not a function of raw popularity — with the sample-size climb of R5 grounded in the jury theorem.

### 3.6 Confidence calibration by sample size — Bayesian shrinkage (R5; Ch. 6)

R5 ("discounted while small, diminishing returns as N grows") has a textbook solution.

- **Shrinkage estimators.** The **Beta–Binomial posterior mean** — `κ·vote + (1−κ)·prior` with `κ = N/(N+k)` — *is* the diminishing-returns confidence curve the book describes. Equivalently: Laplace/additive smoothing (a special case), the **Wilson score interval** for a binomial proportion (Wilson, 1927; Brown, Cai & DasGupta, 2001), and **empirical/hierarchical Bayes** shrinkage (Efron & Morris, 1975; Gelman et al., 2013, *Bayesian Data Analysis*), which learns `k` and the prior from the population of claims rather than hard-coding them.
- **Lower-confidence-bound ranking.** A practical refinement widely used in ranking-under-uncertainty (Wilson lower-bound sorting) is to rank by the *lower bound* of the confidence interval, which automatically penalizes small samples — an off-the-shelf realization of R5.

**Design choice.** Base credibility is a **Beta–Binomial shrinkage estimator** `κ = N/(N+k)` toward a per-node prior, with `k` and the priors learned by **empirical Bayes per evidence-class**, and ranking by a lower confidence bound so under-evaluated proposals are never over-trusted.

### 3.7 Attention allocation and sequential experimentation (R8; Ch. 7)

Chapter 7's attention economy is a *separate* engine from scoring, and the literature is unambiguous about the right tools.

- **Thompson sampling** (Thompson, 1933 — the book's cited origin; Russo, Van Roy et al., 2018, *A Tutorial on Thompson Sampling*; Lattimore & Szepesvári, 2020, *Bandit Algorithms*) is the canonical Bayesian exploration rule and directly implements R8's "measured dose of randomness."
- **Pure exploration / best-arm identification.** Because the goal is to *identify the best proposals* under an evaluation budget rather than to maximize cumulative reward, the more precisely-matched literature is **fixed-budget best-arm identification** (Audibert, Bubeck & Munos, 2010; Bubeck et al.) and **top-k identification** — and **Thompson sampling for budgeted bandits** (Xia et al., 2015) for the explicit evaluation-budget constraint (R8's "retire once reliable" is a budget-reallocation rule).
- **Active learning.** Settles (2009, *Active Learning Literature Survey*): uncertainty sampling ("favour proposals whose standing is still genuinely uncertain") and near-decision-boundary querying ("proposals hovering near the threshold") are standard active-learning heuristics — the book's stated priorities almost verbatim.

**Design choice.** Scoring and attention are **cleanly separated**: the QBAF corroboration score (§3.2) feeds a **budgeted best-arm / active-learning sampler** (Thompson-sampled) that decides who evaluates what. This is where the platform's Bayesian claim is strongest.

### 3.8 Diversity and the solution space (R8; Ch. 7)

R8 also demands that evaluators see *diverse* proposals, not near-duplicates, and that the field be covered across regions.

- **Clustering the opinion space.** Polis (Small et al., 2021; Computational Democracy Project) uses PCA + k-means to find opinion clusters and "consensus statements" — the reference implementation for covering a divided field. The book's own cited technical work, *Hybrid text-rating vector clustering for large-scale deliberative democracy platforms* (Freedi, 2026), is the platform's counterpart.
- **Diversity-aware selection.** Determinantal point processes (Kulesza & Taskar, 2012) and submodular coverage formalize "show samples from across the field," and dovetail with the independence discount of §3.3 (both fight redundancy).

**Design choice.** Diversity is a property of the *sampler and the clustering*, not the score; it lives in the attention layer and shares redundancy machinery with §3.3.

### 3.9 Strategyproofness and robustness to manipulation (R10; Ch. 9)

The book flags strategic voting as open (R10); the literature says why it is hard and what can be done.

- **Impossibility baseline.** Gibbard (1973) & Satterthwaite (1975): no non-trivial deterministic voting rule is strategyproof. Perfect strategyproofness is unattainable; the goal is *bounded* manipulability.
- **Robust aggregation.** Reliability-weighting (§3.4) and independence-discounting (§3.3) blunt brigading and sybil attacks by denying stacked/correlated votes their naïve weight. Randomization (Thompson sampling, §3.7) is known to reduce manipulability (Procaccia, 2010, on randomized social choice). Sybil- and collusion-resistance are active areas (Weyl; Lalley & Weyl).
- **Adversarial evaluation.** The mature practice is to *test* robustness empirically (red-team simulations of coordinated voting) rather than to claim it a priori — matching the book's Chapter-12 testing ethos (R11).

**Design choice.** The system cannot be provably strategyproof, but is made robustly hard to game by combining reliability-weighting, independence discounting, and randomized attention — and ships with a **standing adversarial-simulation harness** as the way R10 is addressed.

### 3.10 Explainability, versioning, and contestability (R11; Ch. 12)

Because the framework is "offered for testing," the score must be explainable and revisable.

- **Argumentation explanations.** A key advantage of a QBAF backbone is *native explanation*: argument-attribution explanations (Rago et al., 2023) and counterfactual explanations for QBAFs (CE-QArg; Wang et al., 2024) can answer "why does this claim have this standing, and what would change it?"
- **Versioned, re-scorable verdicts.** Any AI-assisted classification of evidence must be *versioned* and must *retain raw features* for offline re-scoring, so that a change in the model or taxonomy can be replayed against history — the correct discipline for R11.

**Design choice.** An argumentation-based score is not only more principled (§3.2) but *inherently more contestable*, which is itself a requirement (R11): the engine exposes QBAF-native attribution and counterfactual explanations, and versions every verdict.

---

## 4. Synthesis: the proposed system

The literatures converge on a single coherent architecture. Its components, each independently endorsed by a mature literature rather than by hand-tuned constants:

1. **Backbone — a QBAF over the claim tree** (§3.2; R1, R9), scored bottom-up by a **gradual semantics that provably satisfies the Baroni–Rago–Toni axioms** (DF-QuAD is a valid instance), with cycle-safety enforced structurally.
2. **Base credibility — Bayesian shrinkage** `κ = N/(N+k)` toward a per-node prior (§3.6; R5), with `k` and priors learned by **empirical Bayes** per evidence-class.
3. **Evidence weight = taxonomy base-strength × inferred source reliability** (§3.4; R6): a versioned, EBM-style evidence taxonomy for type priors; a **Dawid–Skene-style estimator** for rater credibility; and a signed weight so that discredited supporting evidence lowers a claim's standing.
4. **Aggregation — noisy-OR with a first-class, improvable independence discount** (§3.3; R4), evolving from text-similarity toward source/author dependence modelling.
5. **Severity as a first-class quantity** (§3.1; R2): represent *how hard a claim has been tested*, not just net vote, so that "a claim that offers nothing to criticise is empty" is scored — and so unexamined-neutral is visibly distinct from survived-scrutiny-neutral.
6. **Confidence bounded away from certainty** (§3.1–3.2; R4): corroboration is never proof.
7. **Attention layer, cleanly separated — a budgeted best-arm / active-learning sampler, Thompson-sampled** (§3.7; R8), sharing redundancy/diversity machinery with clustering (§3.8).
8. **Robustness by construction + a standing adversarial harness** (§3.9; R10): reliability-weighting + independence discount + randomized attention, tested by red-team simulation.
9. **Explainable and versioned** (§3.10; R11): QBAF-native attribution/counterfactual explanations; versioned verdicts with retained raw features for offline re-scoring.

This architecture discharges every requirement of §2, in the book's own terms. The Popperian half (R2–R4) is realized by the QBAF's survival-under-attack semantics and by the explicit severity term; the Bayesian half (R5–R7) by shrinkage-calibrated, reliability-weighted, independence-aware aggregation; the scale and infinity of the solution space (R8–R9) by recursive bottom-up scoring feeding a separated budgeted sampler; and the framework's own commitment to being tested (R10–R11) by adversarial simulation, versioning, and native explanation.

---

## 5. Requirement → chapter → literature → design

| # | Requirement (book) | Chapter(s) | Governing literature | Design choice |
|---|---|---|---|---|
| R1 | Claim network / SON | 3 | QBAF, bipolar frameworks (Cayrol–Lagasquie-Schiex; Baroni–Rago–Toni) | QBAF tree |
| R2 | Falsifiability / severity | 3, 6 | Popper; Mayo (severity); Gelman–Shalizi | Survival-under-attack semantics + explicit severity term |
| R3 | Two epistemologies combined | 6 | Confirmation theory + argumentation | Severity (Popperian) + calibrated confidence (Bayesian) |
| R4 | No collapse; corroboration ≠ proof | 3, 6 | Gradual-semantics axioms; noisy-OR | DF-QuAD + noisy-OR, bounded away from 1 |
| R5 | Confidence discounted by N | 6 | Beta–Binomial shrinkage; Wilson; empirical Bayes | Shrinkage `κ=N/(N+k)`, empirical-Bayes k; lower-bound ranking |
| R6 | Evidence weighted by credibility | 6, 9 | Hahn–Oaksford; Bovens–Hartmann; GRADE/CEBM; Dawid–Skene | Taxonomy base-strength × inferred reliability; signed weight |
| R7 | Aggregate individual judgments | 4, 5 | Condorcet JT; List–Goodin; Baharad–Nitzan–Segal-Halevi | Reliability-weighted, independence-aware jury estimate |
| R8 | Active attention allocation | 7 | Thompson sampling; best-arm ID; active learning; Polis clustering | Budgeted best-arm sampler, separated from the score |
| R9 | Recursion over sub-questions | 9 | Bottom-up gradual semantics; liquid/proxy delegation | Recursive QBAF, ranked summaries passed upward |
| R10 | Robust to strategic voting | 9 | Gibbard–Satterthwaite; randomized social choice; sybil-resistance | Reliability + independence + randomization + red-team harness |
| R11 | Testable, versioned, explainable | 12 | QBAF explanations (attribution, CE-QArg); reproducibility | QBAF-native explanations + versioned, re-scorable verdicts |

---

## 6. References

**Philosophy of science — corroboration & confirmation**
- Popper, K. R. (2002). *The logic of scientific discovery*. Routledge. (Orig. 1959.)
- Popper, K. R. (1963). *Conjectures and refutations*. Routledge & Kegan Paul.
- Popper, K. R., & Miller, D. (1983). A proof of the impossibility of inductive probability. *Nature, 302*, 687–688.
- Howson, C., & Urbach, P. (2006). *Scientific reasoning: The Bayesian approach* (3rd ed.). Open Court.
- Fitelson, B. (2001). *Studies in Bayesian confirmation theory* (PhD thesis).
- Sprenger, J., & Hartmann, S. (2019). *Bayesian philosophy of science*. Oxford University Press.
- Mayo, D. G. (1996). *Error and the growth of experimental knowledge*. University of Chicago Press.
- Mayo, D. G. (2018). *Statistical inference as severe testing*. Cambridge University Press.
- Gelman, A., & Shalizi, C. R. (2013). Philosophy and the practice of Bayesian statistics. *British Journal of Mathematical and Statistical Psychology, 66*(1), 8–38.

**Computational / Bayesian argumentation**
- Cayrol, C., & Lagasquie-Schiex, M.-C. (2005). On the acceptability of arguments in bipolar argumentation frameworks. *ECSQARU*.
- Amgoud, L., & Ben-Naim, J. (2013). Ranking-based semantics for argumentation frameworks. *SUM*.
- Amgoud, L., & Ben-Naim, J. (2016). Axiomatic foundations of acceptability semantics. *KR*.
- Rago, A., Toni, F., Aurisicchio, M., & Baroni, P. (2016). Discontinuity-free decision support with quantitative argumentation debates (DF-QuAD). *KR*.
- Baroni, P., Rago, A., & Toni, F. (2018). How many properties do we need for gradual argumentation? *AAAI*.
- Baroni, P., Rago, A., & Toni, F. (2019). From fine-grained properties to broad principles for gradual argumentation. *IJAR*.
- Potyka, N. (2018/2019). Continuous/modular semantics for QBAFs. *KR / AAAI*.
- Rago, A., et al. (2023). Argument attribution explanations in QBAFs. *ECAI*.
- Wang, X., et al. (2024). CE-QArg: Counterfactual explanations for QBAFs. *arXiv:2407.08497*.
- Hahn, U., & Oaksford, M. (2007). The rationality of informal argumentation: A Bayesian approach to reasoning fallacies. *Psychological Review, 114*(3), 704–732.
- Hahn, U., Harris, A. J. L., & Corner, A. (2009). Argument content and argument source: An exploration. *Informal Logic, 29*(4).
- Bovens, L., & Hartmann, S. (2003). *Bayesian epistemology*. Oxford University Press.

**Evidence, reliability, aggregation**
- Pearl, J. (1988). *Probabilistic reasoning in intelligent systems*. Morgan Kaufmann. [noisy-OR]
- Guyatt, G. H., et al. (2008). GRADE: an emerging consensus on rating quality of evidence. *BMJ, 336*, 924–926.
- Dawid, A. P., & Skene, A. M. (1979). Maximum likelihood estimation of observer error-rates using the EM algorithm. *Applied Statistics, 28*(1), 20–28.
- Raykar, V. C., et al. (2010). Learning from crowds. *JMLR, 11*, 1297–1322.
- Kim, H.-C., & Ghahramani, Z. (2012). Bayesian classifier combination. *AISTATS*.
- Efron, B., & Morris, C. (1975). Data analysis using Stein's estimator and its generalizations. *JASA, 70*, 311–319.
- Brown, L. D., Cai, T. T., & DasGupta, A. (2001). Interval estimation for a binomial proportion. *Statistical Science, 16*(2), 101–133. [Wilson interval]
- Gelman, A., et al. (2013). *Bayesian data analysis* (3rd ed.). CRC Press.

**Epistemic democracy & social choice**
- Condorcet, M. de (1785). *Essai sur l'application de l'analyse à la probabilité des décisions…*
- List, C., & Goodin, R. E. (2001). Epistemic democracy: Generalizing the Condorcet jury theorem. *Journal of Political Philosophy, 9*(3), 277–306.
- Dietrich, F., & Spiekermann, K. (2013). Epistemic democracy with defensible premises. *Economics & Philosophy, 29*(1).
- Baharad, R., Nitzan, S., & Segal-Halevi, E. (2022). One person, one weight: When is weighted voting democratic? *Social Choice and Welfare, 59*(2), 467–493.
- Estlund, D. (2008). *Democratic authority*. Princeton University Press.
- Landemore, H. (2013). *Democratic reason*. Princeton University Press.
- Gibbard, A. (1973). Manipulation of voting schemes. *Econometrica, 41*(4). / Satterthwaite, M. (1975). *JET, 10*(2).
- Kahng, A., Mackenzie, S., & Procaccia, A. (2018). Liquid democracy: An algorithmic perspective. *AAAI*.
- Procaccia, A. (2010). Can approximation circumvent Gibbard–Satterthwaite? *AAAI*.

**Sequential experimentation, active learning, deliberation platforms**
- Thompson, W. R. (1933). On the likelihood that one unknown probability exceeds another… *Biometrika, 25*(3–4), 285–294.
- Russo, D., Van Roy, B., et al. (2018). A tutorial on Thompson sampling. *Foundations and Trends in ML, 11*(1).
- Lattimore, T., & Szepesvári, C. (2020). *Bandit algorithms*. Cambridge University Press.
- Audibert, J.-Y., Bubeck, S., & Munos, R. (2010). Best arm identification in multi-armed bandits. *COLT*.
- Xia, Y., et al. (2015). Thompson sampling for budgeted multi-armed bandits. *IJCAI*.
- Settles, B. (2009). *Active learning literature survey* (TR 1648, University of Wisconsin–Madison).
- Kulesza, A., & Taskar, B. (2012). Determinantal point processes for machine learning. *Foundations and Trends in ML, 5*(2–3).
- Small, C., et al. (2021). Polis: Scaling deliberation by mapping high-dimensional opinion spaces. *Computational Democracy Project*.
- Yaron, T. (2026). *The WizCol deliberative consensus system: A complete technical overview*; and Freedi Project (2026), *Hybrid text-rating vector clustering for large-scale deliberative democracy platforms*.

**The book**
- Yaron, T. (2026). *On Deliberation.* WizCol/Freedi Project. [Chapters 3, 4, 5, 6, 7, 9, 12 as cited throughout.]
