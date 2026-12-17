# Plan: follow what matters, stop copying everything

Status: direction agreed with Tal on 2026-12-17; nothing built yet
Closes: Sentry FREEDI-APP-3X (the unread-marker limit)

## 1. The problem

`statementsSubscribe/{uid}--{statementId}` does four jobs at once: **role**, **following**,
**notification choice** and **read mark**. `setupAdminsForStatement` writes an admin record for every
host on every new statement, so the other three jobs are copied with the role.

Production, read-only count on 2026-12-17:

| What | Records |
|---|---|
| All records | 14,950 |
| Admin records | 12,565 |
| - on spaces, questions, documents and top-level items | 460 |
| - on an item, held by its own author | 6,475 |
| - **on an item, copied to someone else** | **5,630** |
| Copies showing any use (read mark, bookmark, Join or a notification choice) | 39 |
| People holding copies | 53 (one person holds 4,917) |
| Records with a read time / with a seen count above 0 | 598 / 266 |

## 2. The target

**Container** = a space (group), a question, a document, anything with `isDocument: true`, and
anything directly under `top`. **Item** = everything else: answers, messages, paragraphs, comments,
suggestions, evidence.

| Job | Where it lives |
|---|---|
| Role | On containers only. An item's hosts are the hosts of its nearest container and of its top. |
| Following | A record on a container, or on an item you wrote, replied to or chose to follow. |
| Notification choice | On that same record. |
| Read mark | Space: stays on its record, which Home already loads. Everything below: one `readMarks/{uid}--{topParentId}` document. |

**Questions and spaces keep their host copies, on purpose.** They are few (460 of 12,565), and nearly
every rule that checks only "its own record" checks a container: `synthesisQueue`, `joinDelegates`,
`joinFormSubmissions`, `emailSubscribers`, `votes` and others. Keeping them means those rules do not
change. This makes the work much smaller than the "about 30 places" first estimated.

### Who hears about what

| Event | Today | After |
|---|---|---|
| New answer in a question | Its hosts and followers | The same |
| Reply under an answer | The author and **every host** | The author, people who replied there, people who chose to follow it, and followers of the question who picked "Everything" |

New for everyone, not only hosts: **replying to an answer makes you follow it.** Without this, "hear
where you took part" cannot work.

### What changes on screen

- A host sees no unread number on an answer they never opened and did not write. Today it shows every
  message as unread.
- A host's Discussions list on Home holds questions and their own answers, not everyone's answers.
- Host controls stay exactly as they are. Any lost control is a bug.

## 3. Steps

Each step is its own branch, merged to local `dev` and deployable alone. Order matters: **read marks
come before the copies stop**, because today opening an answer records nothing unless you hold a
record on it.

### Step 1. Checks look upward (nothing changes on screen)

| # | Task | Files |
|---|---|---|
| 1.1 | Shared `isContainer(statement)`, with tests for every `StatementType`, `isDocument` and `top` | `packages/shared-types` (rebuild, repack the functions `.tgz`) |
| 1.2 | Server `nearestContainerId(statement)`: walks `parentId`, stops on loops, never trusts `parents` (often only the top and the direct parent) | new `functions/src/utils/nearestContainer.ts` |
| 1.3 | `findStatementAdminSource` also accepts a host of the nearest container | `functions/src/progress/assertStatementAdmin.ts` |
| 1.4 | `fullExport` moves to that check; delete the narrower duplicate | `functions/src/fn_fullExport.ts`, `functions/src/utils/assertStatementAdmin.ts` |
| 1.5 | `/statements`: `isAuthorized` and `isHostOfAnswer` also accept a host of the parent's parent, checked **last** | `firestore.rules` |
| 1.6 | One hook, `useHostRole(statementId)`: own role, else nearest container, else top | new `src/controllers/hooks/useHostRole.ts` |
| 1.7 | Use it wherever the open item, or the parent of a message, can be an answer | `useStatementSelectors.ts`, `StatementTopNav.tsx`, `StatementBottomNav.tsx`, `SuggestionComment.tsx`, `ChatMessageCard.tsx`, `TreeOptionNode.tsx`, `TreeMessageNode.tsx`, `StatementInfo.tsx`, `useRouteTargets.ts`, `MindMap.tsx`, `EnhancedMindMap.tsx` |

Why two levels up in the rules is enough: 125 copies sit deeper than that, and only 5 of those belong
to someone who is not also a host of the top. Going two levels costs 2 extra reads against a limit of
10, so `tests/rules/private-statement-budget.test.mjs` must still pass.

Tests: for a host of the top, a host of the question only, the author, a member, a banned person and an
outsider, with **no record on the item**: edit, hide, delete and restore an answer, and a message under
it. Today's copies would hide a mistake, so every test world must leave them out.

Deploy: rules, the functions that import 1.3 and 1.4, main hosting.

### Step 2. Read marks in one small document

```ts
// readMarks/{uid}--{topParentId}
{ userId: string; topParentId: string; lastUpdate: number;
  seen: Record<statementId, { count: number; at: number }> }
```

| # | Task | Files |
|---|---|---|
| 2.1 | `Collections.readMarks`, schema and type | `packages/shared-types` |
| 2.2 | Rules: owner only; id must match `userId` and `topParentId`; only these fields; `seen` at most 2,000 entries | `firestore.rules` |
| 2.3 | Turn off automatic indexing for `seen`. Otherwise every entry adds index entries, towards Firestore's per-document limit | `firestore.indexes.json` (`fieldOverrides`) |
| 2.4 | `updateLastReadTimestamp` writes the mark for anything below the top, in a transaction, never lower than stored; at 2,000 entries it drops the oldest. No record is needed, so the retry loop goes | `setSubscriptions.ts`, `useMarkDiscussionRead.ts` |
| 2.5 | Replace the paged query with one document read; remove `UNREAD_TREE_*` and the limit error | `fetchTreeSubscriptions.ts`, `useTreeSeenMarkers.ts`, `src/constants/common.ts` |
| 2.6 | An item you wrote counts as "seen 0" when it has no mark, so replies to it show | `unreadSelectors.ts` |
| 2.7 | Your own message raises your own marks: one write to `readMarks`, only for entries already there | `functions/src/unread/messageCounter.ts` |
| 2.8 | Copy existing marks (at most 598 records). Dry run by default, safe to run twice | new `functions/scripts/backfillReadMarks.ts` |
| 2.9 | Deleting a space deletes its `readMarks` | `functions/src/fn_subscriptions.ts` |

`lastReadTimestamp` is written today and read nowhere, so it is not carried over.

Tests: never goes backwards; two tabs; the 2,000 limit; another person is refused; opening an answer
with no record clears its number and a later message shows 1.

Deploy: indexes first, then rules, functions, the copy script, main hosting. **Never use `--force` on
indexes**; if Firebase offers to delete anything, answer no.

### Step 3. Stop the copies

| # | Task | Files |
|---|---|---|
| 3.1 | Item: write only the author's record. Container: author plus inherited hosts, read from the nearest **container** above, not the direct parent (a question under an answer would otherwise find no hosts) | `functions/src/setupAdminsForStatement.ts` |
| 3.2 | Mark each inherited container record with `inheritedFrom: <statementId>` | same, `StatementSubscription.ts` |
| 3.3 | An item that becomes a container (answer to question, or `isDocument` set) gets its inherited hosts then | new route in `functions/src/statementDispatch/` |
| 3.4 | Replying under an answer creates a `member` record on it if none exists: in-app and push on, email off, **no email address stored**. Never replaces an existing record | `functions/src/fn_statementCreation.ts` |
| 3.5 | On an item, a person reads only their own record; hosts above read all. Otherwise 3.4 would let anyone who replied read the author's email | `firestore.rules` (`subscriptionReadOk`) |
| 3.6 | Items stop keeping a member count, so a follow no longer rewrites the answer for everyone watching | `functions/src/fn_subscriptionLifecycle.ts` |
| 3.7 | Correct the comments that rely on inherited copies | `fn_notifications.ts`, `classHome.ts`, `apps/join/src/lib/joinSubscriptions.ts` |

Tests: 10 hosts and a new answer give **1** record, not 11; a new question still gives 11; the reply
table in section 2, row by row; Class and Sign suites stay green.

Deploy: rules, then `onStatementCreated`, `onStatementWriteDispatch`, `onSubscriptionCreatedMembership`
and `onSubscriptionDeletedMembership`.

**To undo:** redeploy the previous `setupAdminsForStatement`. Items created in between are still
managed through step 1, so no data repair is needed.

### Step 4. Follow and mute on screen

Starts with an IA spec, `docs/ia/main-follow-and-mute.md`, as the project rules require. It decides the
final labels. Proposal:

| Where | Choice | Stored as (on your record) |
|---|---|---|
| Question | **Everything**: new answers and every reply | `notifyOnAllReplies: true` (new field) |
| Question | **Normal**: new answers, and replies where you take part | nothing set (the default) |
| Question | **Quiet** | `notificationFrequency: NONE` (exists) |
| Answer | **Follow / Mute** | a record on the answer, or `NONE` on it |

For a reply, `notifyStatementSubscribers` also loads the question's followers with
`notifyOnAllReplies`. A mute on the answer wins over "Everything" on the question. The existing
`notifyOnReplies` and `notifyOnNewAnswers` choices keep working. All languages are translated.

### Step 5. Remove the old copies

Run after at least a week of normal use on steps 1 to 3.

`functions/scripts/removeInheritedItemRecords.ts`, dry run by default. It deletes a record only when
**all** of these hold:

1. The live statement exists and is an item.
2. The role is `admin` and the holder is not the statement's creator.
3. The holder is a host of its nearest container or of its top.
4. The record shows no use: no bookmark, Join or Class field, notification choice or `isDocument`.
   Read marks do not count, because step 2 moved them.

About 5,000 records should qualify. Two groups are listed for Tal and **not** deleted:

- **663 whose holder is not a host above.** Some are answer authors, who today become admins of the
  messages under their answer. Others may be former hosts (see step 6).
- Those kept by rule 4 (part of the 39 with use).

Before running: confirm that day's Firestore backup exists, and save the ids and contents of everything
to be deleted. Delete in small batches. Each deletion starts a function, which 3.6 makes cheap.

Then close FREEDI-APP-3X, remove `seenMessageCount` from records below the top, and update
`docs/architecture/ARCHITECTURE.md` section 9.

### Step 6. Two faults found on the way (recommended)

| Fault | Fix |
|---|---|
| **A removed host keeps control of older items and questions.** Changing a role writes one record, and the copies below keep `admin`. New hosts have the opposite gap. | Step 5 fixes items. For questions: when a role changes on a container, update the records below marked `inheritedFrom` it. Older ones need a one-time marking. |
| **Two lookups read only 200 records, in no useful order:** `readScopes.ts` (which private levels you may read) and `questionSearchScopes.ts` (search by meaning). Someone with more can miss their real role. | Step 5 relieves it. Also read the top's record directly, and ask only for containers. |

### Not now: very large spaces

Home already sends at most one update a minute per discussion, so there is no need to build the
"noticeboard" mode yet. Reconsider when one space passes about 5,000 followers.

## 4. What one returning user changes

- No long period of supporting old and new together: steps 1 to 3 can ship close to each other, and the
  read-mark switch needs no compatibility code.
- Tal can check the host view directly after each step.

It does **not** make other people's data disposable. 53 people hold copies and thousands of answers
belong to others, so authors' records stay and every deletion is listed first.

## 5. Risks

| Risk | Guard |
|---|---|
| A host loses a control on an answer | Step 1 ships first; tests run without copies; Tal checks edit, hide, delete and restore on someone else's answer |
| Rules go over Firestore's read limit | The new check runs last; the budget test |
| Class or Sign relied on a copy | Both suites, plus a real lesson and a real document before step 3 is deployed |
| Someone stops hearing about replies they want | "Everything" in step 4. Until it ships, hosts hear only where they wrote or replied |
| The cleanup deletes a real record | Four conditions, dry run, saved copy, daily backup |

## 6. Done when

- A new answer in a space with many hosts creates 1 record.
- Opening a space reads 1 read-mark document, not up to 1,000 records.
- Tal's 1,290 records in the space from FREEDI-APP-3X drop to about 330: 320 own answers plus questions.
- FREEDI-APP-3X has not returned two weeks after step 2.
- A host can still do everything they could before.

## 7. Checks for every step

`npm run check-all`, `npm run test:rules:exec`, the functions tests (one full run at a time, for
memory), then a browser check as host, as author and as visitor. Each production deploy is asked for
separately.
