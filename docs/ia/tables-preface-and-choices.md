# Tables: Explanation page and Who chose what — IA spec

Status: draft · 2026-11-23 · Amends shared-table-assignment.md §1, §2, §10 (ONLY once Tal confirms feature 2's privacy change; the host sees choices, never position).

## 1. Audiences
| Audience | Goal | Must never see |
|---|---|---|
| Host | brief guests before they register; see demand per topic and who chose what | anyone's position |
| Guest | read the host's note, then register | others' choices |
| Room (projector) | unchanged | any choice or count of choices |

## 2. Object model
- **Explanation page**: 0..1 per table assignment, `settings.explanationPage`, MC's props: `title`, `content` (markdown with inline images), optional `heroImageUrl`. MC's position/order dropped: always before the name step. Absent = no page. Editable in draft and through Fix details; shown from registrationOpen onward.
- **Topic demand (counts)**: per topic: ranked 1st / 2nd / 3rd, total who ranked it. In "sit where you like" mode it is the existing `chosenCount`. Server-derived, never stored on topic docs (guests can read topic docs).
- **Person's choices**: view of `TableAssignmentParticipant.preferences` (topic ids, rank order), host only. Position never included.
- None of these are Statements.

## 3. Labels
| Concept | EN | HE | i18n key | Code |
|---|---|---|---|---|
| Preface | Explanation page | דף הסבר | `tableAssignment.explanation` | `settings.explanationPage` (retire: preface, note, intro) |
| Add / remove | Add / Remove explanation page | הוספת דף הסבר / הסרת דף הסבר | `.explanation.add` / `.remove` | noun forms, not MC's "הוסף" |
| Title / text / picture | Page title / Text / Top picture | כותרת הדף / תוכן / תמונה בראש הדף | `.explanation.title` / `.content` / `.hero` | `title` / `content` / `heroImageUrl` |
| Guest button | Continue | המשך | `tableAssignment.continue` (existing) | |
| Reopen link | Read the explanation again | לקריאת דף ההסבר | `.explanation.reopen` | |
| Per-topic counts | Choices by topic | הבחירות לפי נושא | `tableAssignment.demand` | `TablesTopicDemand` |
| Ranked at n | Ranked it 1st/2nd/3rd | דירגו ראשון / שני / שלישי | `.demand.rank1..3` | `ranked[0..2]` — do NOT reuse `choice.first` (that means *seated at* first choice) |
| Total | Ranked this topic | דירגו את הנושא | `.demand.total` (plurals) | `total` |
| Per-guest list | Who chose what | מי בחר מה | `tableAssignment.whoChose` | `TablesPersonChoices` (twin of "Who sits where") |

Locales are app-local: `apps/tables/src/lib/locales/{he,en,ar}.ts` — every key in all three.

## 4. Hierarchy
Host: 0 My table assignments → 1 Setup (new "Explanation page" card after "When and where", ahead of topic count) · 1 Registration open (adds "Choices by topic" in ranked mode; each topic row links to depth-2 list filtered to that topic) · 2 Assignment preview ("Choices by topic" inside Full data, collapsed) · 2 Registered participants (each name row shows that person's 1-2-3 topics) · Modal Fix details (gains the Explanation page card).
Guest: 0 `/sessions/:id` by state — new first state "explanation" when the page is set and the person is not registered · 1 `/sessions/:id/explanation` reopened from Waiting and My table.

## 5. Navigation
- Explanation is NOT a numbered step ("Step 1 of 3" and `stepsHint` unchanged).
- המשך → name form; browser back from name form → the page.
- Returning: registered → own state, page one tap away via "לקריאת דף ההסבר". Unregistered who pressed Continue in this browser → skip (localStorage flag per session, try/catch, convenience only).
- Not open / Closed-not-registered / Ended: no page. Room screen and print: never choices or demand.

## 6. Task flows
- Host add page: Setup → "הוספת דף הסבר" → type title + text, drop pictures onto the top-picture area or into the text (NO URL field) → autosaved.
- Host see demand: Registration open → Choices by topic.
- Host who chose X: tap topic row → list filtered to people who ranked X.
- Guest: Explanation page → המשך → name → rank → position.

## 7. Screen inventory / states
- Explanation page: empty → skipped; loading → link-home skeleton; error → retry; done → name form.
- Setup card: empty → Add button only; pictures before a draft exists → "type the gathering name first, then add pictures" (MC pattern); upload failed → message on drop zone, text kept; uploading shown on drop zone.
- Choices by topic: 0 registered → existing link/QR lead; registered but nobody ranked → "no choices yet"; loading placeholders; error retry; not host → list; hidden for one-topic sessions; "sit where you like" keeps TopicCounts.
- Who chose what: didn't rank → "לא דירגו"; `answersErasedAt` set → "the choices were erased after the gathering"; error → retry, names still shown.

## 8. Findability
Who chose what keeps registration order + existing name search, adds one filter row: All / a topic (ranked at any place) / Did not rank. Topics in setup order with totals, not re-sorted.

## 9. Open questions
1. Privacy reversal (feature 2) — pending Tal.
2. Tell guests: add to `rank.note` "המארח יכול לראות את הבחירות שלכם" — pending Tal.
3. Demand refreshes when the live registered counter changes (debounced), not a per-choice feed.
4. One page only.
5. Draft text readable through the session doc like the title — acceptable.

## Data shape
- Model: `TableAssignmentSettingsSchema` gets `explanationPage: optional(TableAssignmentExplanationPageSchema)` in `packages/shared-types/src/models/tableAssignment/tableAssignmentModel.ts`, built with valibot `pick(SurveyExplanationPageSchema, ['title','content','heroImageUrl'])` so props stay identical to MC. Add a length cap on `content`.
- Save: written by `tablesSaveSettings` (functions/src/tableAssignment/fn_tablesSaveSettings.ts): add to `mergedSettings` with `clearable` (null removes) and to `settingsRequest` / `setupDraft.ts`; also `tablesFixDetails`.
- Pictures: Storage `tableAssignments/{sessionId}/explanation/{file}`; write = host only via storage.rules `firestore.get(/databases/(default)/documents/tableAssignments/$(sessionId)).data.hostUid == request.auth.uid` + image type and size limits; read = signed-in. Tables has no Storage or markdown renderer today — needs a SANITISING renderer.
- Choices: new host callable `tablesChoices({sessionId})`: `assertHost`, Admin read of `tableAssignmentParticipants`, returns `{ topics:[{topicId, ranked:[n1,n2,n3], total}], noPreference, people:[{uid, fullName, registeredAt, choices: topicId[]}] }`. Never position. Never written to roster/topic docs/runs. Readable by session `hostUid` only.
