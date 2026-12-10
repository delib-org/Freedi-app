# Tables: Explanation page and Choices by topic — IA spec

Status: built 2026-11-23 · Does NOT amend shared-table-assignment.md §1, §2, §10: the host sees counts per topic, never which guest chose what, and never anyone's position (Tal 2026-11-23: counts only, promise kept).

## 1. Audiences
| Audience | Goal | Must never see |
|---|---|---|
| Host | brief guests before they register; see demand per topic (counts) | any guest's choices or position |
| Guest | read the host's note, then register | others' choices |
| Room (projector) | unchanged | any choice or count of choices |

## 2. Object model
- **Explanation page**: 0..1 per table assignment, `settings.explanationPage`, MC's props: `title`, `content` (markdown with inline images), optional `heroImageUrl`. MC's position/order dropped: always before the name step. Absent = no page. Editable in draft and through Fix details; shown from registrationOpen onward.
- **Topic demand (counts)**: per topic: ranked 1st / 2nd / 3rd, total who ranked it, plus how many ranked nothing. In "sit where you like" mode it is the existing `chosenCount`. Server-derived, never stored on topic docs (guests can read topic docs).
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
| Total | Ranked this topic | דירגו את הנושא | `.demand.total` | `total` |
| Nobody-ranked count | Did not rank | לא דירגו | `.demand.noPreference` | `noPreference` |

Locales are app-local: `apps/tables/src/lib/locales/{he,en,ar}.ts` — every key in all three.

## 4. Hierarchy
Host: 0 My table assignments → 1 Setup (new "Explanation page" card after "When and where", ahead of topic count) · 1 Registration open (adds "Choices by topic" in ranked mode; topic rows are plain rows, not links) · 2 Assignment preview ("Choices by topic" inside Full data, collapsed) · Modal Fix details (gains the Explanation page card).
Guest: 0 `/sessions/:id` by state — new first state "explanation" when the page is set and the person is not registered · 1 `/sessions/:id/explanation` reopened from Waiting and My table.

## 5. Navigation
- Explanation is NOT a numbered step ("Step 1 of 3" and `stepsHint` unchanged).
- המשך → name form; browser back from name form → the page.
- Returning: registered → own state, page one tap away via "לקריאת דף ההסבר". Unregistered who pressed Continue in this browser → skip (localStorage flag per session, try/catch, convenience only).
- Not open / Closed-not-registered / Ended: no page. Room screen and print: never choices or demand.

## 6. Task flows
- Host add page: Setup → "הוספת דף הסבר" → type title + text, drop pictures onto the top-picture area or into the text (NO URL field) → autosaved.
- Host see demand: Registration open → Choices by topic.
- Guest: Explanation page → המשך → name → rank → position.

## 7. Screen inventory / states
- Explanation page: empty → skipped; loading → link-home skeleton; error → retry; done → name form.
- Setup card: empty → Add button only; pictures before a draft exists → "type the gathering name first, then add pictures" (MC pattern); upload failed → message on drop zone, text kept; uploading shown on drop zone.
- Choices by topic: 0 registered → existing link/QR lead (panel hidden); registered but nobody ranked → "no choices yet"; loading placeholders; error retry; not host → never shown; hidden for one-topic sessions; "sit where you like" keeps TopicCounts.

## 8. Findability
Topics in setup order with totals, not re-sorted.

## 9. Open questions
1. Privacy reversal — RESOLVED: counts only, promise kept (Tal 2026-11-23). No per-guest list, no notice text for guests, no rules relaxation for `tableAssignmentParticipants`.
2. Demand refreshes when the live registered counter changes (debounced), not a per-choice feed; "Update" asks at once.
3. One page only.
4. Draft text readable through the session doc like the title — acceptable.
5. With very few registrants a count equals one person's choice. The preview already refuses below five people for the same reason; whether to hide counts below that number is open (not built).

## Data shape
- Model: `TableAssignmentSettingsSchema` gets `explanationPage: optional(TableAssignmentExplanationPageSchema)` in `packages/shared-types/src/models/tableAssignment/tableAssignmentModel.ts`, with the same props as MC's `SurveyExplanationPageSchema` (title, content, heroImageUrl), kept identical by a compile-time check (valibot `pick` is not in the shared-types test mock). Length caps on `title` and `content`; `heroImageUrl` must be https.
- Save: written by `tablesSaveSettings` (functions/src/tableAssignment/fn_tablesSaveSettings.ts): in `mergedSettings` with `clearable` (null removes) and in `settingsRequest` / `setupDraft.ts`; also `tablesFixDetails`.
- Pictures: Storage `tableAssignments/{sessionId}/explanation/{file}`; write = host only via storage.rules `firestore.get(/databases/(default)/documents/tableAssignments/$(sessionId)).data.hostUid == request.auth.uid` + image type and size limits (no SVG); read = signed-in. Rendered through a SANITISING markdown renderer (marked + DOMPurify).
- Choices: host callable `tablesChoices({sessionId})`: host only, Admin read of `tableAssignmentParticipants`, returns `{ topics:[{topicId, ranked:[n1,n2,n3], total}], noPreference }`. Counts only: no uid, name or per-person answer. Ranked mode only. Never written to roster/topic docs/runs.
