# The Recursive Statement Model

*Architectural and epistemic specification — separating Corroboration from Evaluation within a unified recursive structure in the WizCol / Freedi platform.*

---

## 1. The Problem This Model Solves

A proposal for action in public deliberation (e.g., *"Let's make Ahuza Street more open to commerce"*) is never a single falsifiable claim. It is a bundle that mixes three distinct elements:

* **Background facts / premises** that can be tested or refuted (e.g., *"Ahuza Street exists"*, *"The municipality has the legal authority to change the street's zoning"*).
* **Value preferences** that cannot be falsified (*"We want a vibrant commercial street"*).
* **Expected consequences** that carry both an epistemic dimension (will they actually happen?) and a normative dimension (are they desirable to us?).

Applying a Popperian–Bayesian corroboration mechanism directly to the entire proposal conflates **truth/feasibility** with **values/preferences**. The recursive model resolves this by introducing a single, unified base unit.

---

## 2. General Definition: The Statement

Every unit in a deliberation — whether a proposal, premise, consequence, or piece of evidence — is represented as a single recursive object: a **Statement ($S$)**.

Every statement carries **two independent axes** (both optional, depending on the statement's role in context):

1. **Corroboration (`[0, 1]`):**  
   How valid, well-supported, and battle-tested the statement is against attempted refutation. Computed via the Popperian–Bayesian mechanism (Engine B: `Bayesian Shrinkage` + `Noisy-OR` + `DF-QuAD`).
2. **Evaluation / Values-fit (`[-1, +1]`):**  
   Assuming the statement holds or occurs, how desirable or aligned it is with participants' values (e.g., measured on the 5-face scale).

---

## 3. Recursive Structure: Three Relationship Types

Recursion emerges because any statement can connect to other statements through three distinct relationship types:

| Relationship Type | Meaning | What Flows Through It | Example |
| :--- | :--- | :--- | :--- |
| **Premises (`Premises`)** | Underlying statements that must hold for the parent statement to stand | **Corroboration** (`AND` logic — a refuted link undermines the parent statement) | *"Ahuza Street exists"*, *"Legal authority to rezone exists"* |
| **Evidence (`Evidence`)** | Statements that support or refute the validity of another statement | **Corroboration** (`Noisy-OR` + `DF-QuAD` — independent evidence accumulates or attacks) | *"Observational study from a neighboring city"*, *"Traffic engineer's expert opinion"* |
| **Consequences (`Consequences`)** | Statements that follow from enacting the parent statement (*"If $S$, then $S_i$"*) | **Corroboration + Evaluation** (Will it happen? And how good or bad is it for us?) | *"Store revenues will rise"*, *"Parking congestion will worsen"* |

---

## 4. How All Deliberation Elements Map to One Model

* **Atomic background fact** (*"Ahuza Street exists"*):  
  A statement with no premises. Carries **Corroboration** ($\approx 1$), with no need for **Evaluation**.
* **Evidence** (*"Study from a neighboring city"*):  
  A statement linked via `Evidence` to another statement. Carries its own **Corroboration** (which can itself be recursively attacked or supported by further evidence), with no need for **Evaluation**.
* **Consequence** (*"Parking congestion will worsen"*):  
  A statement linked via `Consequence` to a proposal. Carries both **Corroboration** (will this actually happen?) and **Evaluation** (how desirable or harmful is it?).
* **Solution proposal** (*"Make Ahuza Street more open to commerce"*):  
  A composite statement. Carries an overall **Evaluation**, rests on a chain of `Premises` (requiring corroboration), and links to `Consequences` (each carrying both corroboration and evaluation).

---

## 5. Key Logical Principle: `Premises` vs. `Evidence`

Within the recursive structure, corroboration flows differently across the two epistemic relationship types:

* **Across `Evidence` links:**  
  Aggregation follows **Noisy-OR** logic — if one supporting piece of evidence is weak or refuted, other independent evidence can still sustain the statement's corroboration.
* **Across `Premises` links:**  
  Dependency follows a **necessary-chain (`AND`)** logic — if a single necessary premise in the chain is refuted (corroboration near `0`), the statement relying on it cannot stand, even if all other premises are strongly corroborated.

---

## 6. Open Design Questions

1. **Corroboration propagation from `Premises`:** Defining the exact mathematical `AND` operator (e.g., product or soft minimum) for a chain of necessary claims.
2. **Connecting `Consequences` to a proposal's `Evaluation`:** Deciding between presenting a transparent map of consequences that informs human judgment versus computing an automatic weighted rollup ($\text{Corroboration}_i \times \text{Evaluation}_i$).

**Decided in Sign Research Mode (December 2026).** Other apps may decide differently.

1. *Premises: a mark, not a multiplier.* A statement with a needed premise whose corroboration is 0.2 or less (two clear rejections) is **blocked**: it says which premise failed, and cannot replace the current text. Its own scores do not change. A premise that most examiners call *not needed* does nothing. An untested premise counts as waiting. So repeating a premise, or writing a long statement, costs nothing by itself.
2. *Consequences: a transparent map.* People judge whether each would happen and how good it would be (five faces, -1 to 1). No rollup: the Evaluation of a statement stays the people's own vote.

Two additions: a **question** has no truth value and moves no score; an answer folds into a new statement, and becomes one of its premises. Critiques of the old statement are asked again on the new one, at half severity. In Sign, aggregation across `Evidence` is the Beta model of [beta-evidence-v2](./beta-evidence-v2.md), not Noisy-OR.
