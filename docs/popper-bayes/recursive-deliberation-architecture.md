# System Architecture: Evaluating and Corroborating Solutions in a Recursive Deliberation Model

*Implementation guide for building a Firebase / Firestore deliberation system that receives a solution to a question and separates Evaluation (Values-fit) from Corroboration (Popperian–Bayesian) across its constituent parts.*

---

## 1. Core Data Model (Firestore): One Object (`Statement`), Three Relationship Types

Instead of creating separate collections for proposals, premises, consequences, and evidence, every item in a deliberation is stored as a single recursive document type — **`Statement`** — carrying two optional, independent axes:

* `corroboration` (`[0, 1]`): The Popperian–Bayesian epistemic validity score.
* `evaluation` (`[-1, +1]`): The normative value-alignment score (e.g., the 5-face scale).

Relationships between statements are defined via a `relationType` field linking a child statement to its parent:

| `relationType` | Role | What It Tests / Measures |
| :--- | :--- | :--- |
| **`premise`** | Underlying assumption or component | Must hold true for the parent statement to stand (Corroboration only) |
| **`consequence`** | Expected outcome of enacting a solution | Whether it will happen (Corroboration) and how desirable it is (Evaluation) |
| **`evidence`** | Supporting or refuting argument/data | Increases or decreases the Corroboration of another statement |

---

## 2. End-to-End System Workflow

### Stage A: Solution Submission (Evaluation Layer)
A participant submits a solution to a question (e.g., *"Make Ahuza Street more open to commerce"*).

* The solution is created as a `Statement` under the question.
* **Immediate action:** Participants can immediately submit an **`Evaluation`** on the 5-face scale to indicate whether they want this outcome. Popperian corroboration is not applied directly to the un-decomposed proposal.

### Stage B: Solution Decomposition
To enable targeted criticism and corroboration, the solution is broken down into two child lists (either authored directly by participants, or drafted by Gemini and approved/edited by users):

1. **Premises (`premise`):** *"What must be true for this solution to work?"*  
   Example: *"The municipality has the legal authority to change the street's zoning."*
2. **Consequences (`consequence`):** *"What will happen if we enact this?"*  
   Examples: *"Local store revenues will increase"*, *"Parking congestion will worsen."*

### Stage C: Parallel Work on the Parts (Corroboration vs. Evaluation)
Once decomposed, the two axes operate cleanly without conflating facts and values:

* **On each `premise`:** Participants add only **`evidence`** (supporting or refuting). There is no value voting—only epistemic testing of whether the premise holds.
* **On each `consequence`:** Participants engage on two separate axes:
  * Add **`evidence`** to test **whether the consequence will actually occur** (updates `corroboration`).
  * Vote on the 5-face scale to rate **how good or bad that outcome is** (updates `evaluation`).
* **On each `evidence` node:** Participants can attach further **`evidence`** supporting or refuting it, enabling full bottom-up recursion.

### Stage D: Bottom-Up Recalculation (Cloud Functions)
Whenever a new piece of evidence or a vote is written to Firestore, a trigger (`recomputeAncestors`) walks up the tree and updates parent scores according to the `relationType`:

1. **`evidence` $\rightarrow$ Parent:** Runs **Engine B** (`Bayesian Shrinkage` $\rightarrow$ `Independence Discount` $\rightarrow$ `Noisy-OR` $\rightarrow$ `DF-QuAD`) to update the parent's `corroboration` score.
2. **`premise` $\rightarrow$ Solution:** Applies **`AND` logic** — if a single necessary premise is refuted (`corroboration` approaches `0`), the system flags the solution as blocked or unfeasible, without erasing its normative `evaluation`.
3. **`consequence` $\rightarrow$ Solution:** Consequences are surfaced alongside the solution as a **Consequence Map**. A severe concern (`evaluation = -1`) that has been refuted by evidence (`corroboration = 0.15`) carries low weight, while a well-corroborated negative consequence stands out as a real blocker to solve.

---

## 3. UX Strategy: Keeping It Simple for All Participants

To ensure accessibility for broad community audiences (including non-technical users and 80-year-old participants) without exposing formal logic machinery:

* **Simple by default:** The main view remains clean — Question, Solutions, and the 5-face Evaluation scale (consistent with Mass-Consensus).
* **Progressive disclosure for depth:** Only when a participant clicks **"Examine / Critique"** on a solution do the two structured tabs open beneath it:
  * **"Is this feasible?"** (`Premises` + `Evidence`)
  * **"What will happen if we do this?"** (`Consequences` + `Evidence` + `Evaluation`)
