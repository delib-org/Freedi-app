import { Unsubscribe } from 'firebase/auth';
import { and, getDocs, limit, or, orderBy, query, startAfter, where } from 'firebase/firestore';
import type { QuerySnapshot } from 'firebase/firestore';
import { FIREBASE } from '@/constants/common';
import { listenerManager } from '@/controllers/utils/ListenerManager';
import { firstLoadThenListen } from '@/controllers/utils/firstLoadThenListen';
import { logError } from '@/utils/errorHandling';
import { normalizeStatementData, convertTimestampsToMillis } from '@/helpers/timestampHelpers';
import { membersOfStatementQuery } from '@/controllers/db/membership/membersPage';
import { dropStatementsDeletedOnServer } from './dropStatementsDeletedOnServer';

// Redux Store
import {
	createSubscriptionRef,
	createStatementRef,
	createCollectionRef,
} from '@/utils/firebaseUtils';
import {
	deleteStatement,
	removeMembership,
	setMembership,
	setStatement,
	setStatementSubscription,
	setStatements,
} from '@/redux/statements/statementsSlice';
import { AppDispatch, store } from '@/redux/store';
import {
	StatementSubscription,
	StatementSubscriptionSchema,
	Role,
	Collections,
	StatementType,
	Statement,
	StatementSchema,
	Creator,
} from '@freedi/shared-types';

import { parse, safeParse, flatten } from 'valibot';
import React from 'react';
import {
	createManagedDocumentListener,
	createManagedCollectionListener,
	generateListenerKey,
} from '@/controllers/utils/firestoreListenerHelpers';
import { DISCUSSABLE_STATEMENT_TYPES } from '@/helpers/statementTypeHelpers';
import { childListScopes, listenInScopes, scopeChunksOf } from './readScopes';

// Tracks subscription docs whose schema-validation failure we've already
// logged this session, so a malformed doc on a hot listener doesn't spam the
// console every time the snapshot re-fires. Cleared automatically when the
// page reloads.
const loggedSubscriptionFallbacks = new Set<string>();

// Helpers
export const listenToStatementSubscription = (
	statementId: string,
	creator: Creator,
	setHasSubscription?: React.Dispatch<React.SetStateAction<boolean>>,
): Unsubscribe => {
	try {
		const dispatch = store.dispatch;
		const docId = `${creator.uid}--${statementId}`;
		const statementsSubscribeRef = createSubscriptionRef(docId);

		const listenerKey = generateListenerKey('statement-subscription', 'subscription', docId);

		// Track if we've already handled the error to prevent infinite loops
		let errorHandled = false;
		// Initialize to noop to avoid null window between listener creation and assignment
		let unsubscribeFn: Unsubscribe = () => {};

		const listener = createManagedDocumentListener(
			statementsSubscribeRef,
			listenerKey,
			(statementSubscriptionDB) => {
				try {
					if (!statementSubscriptionDB.exists()) {
						// No subscription found

						if (setHasSubscription) setHasSubscription(false);

						return;
					}
					const rawData = convertTimestampsToMillis(statementSubscriptionDB.data()) as Record<
						string,
						unknown
					>;

					const parseResult = safeParse(StatementSubscriptionSchema, rawData);
					let statementSubscription: StatementSubscription;

					if (parseResult.success) {
						statementSubscription = parseResult.output as StatementSubscription;
					} else {
						// Partial/malformed subscription doc — salvage what we can so the
						// page can still render the user's role rather than dropping the
						// update entirely. The separate statement listener will fill any
						// gaps in the embedded statement copy. Log once per docId so a
						// hot listener doesn't spam the console.
						if (!loggedSubscriptionFallbacks.has(docId)) {
							loggedSubscriptionFallbacks.add(docId);
							const missingFields = parseResult.issues
								.map((i) => i.path?.map((p) => String((p as { key?: unknown }).key)).join('.'))
								.filter(Boolean)
								.join(', ');
							console.warn(
								`[listenToStatementSubscription] subscription ${docId} missing/invalid fields (${missingFields}); using fallback so UI keeps rendering.`,
							);
						}

						statementSubscription = {
							statementsSubscribeId: docId,
							statementId,
							userId: creator.uid,
							user: creator,
							role: (rawData.role as Role) ?? Role.unsubscribed,
							lastUpdate: (rawData.lastUpdate as number) ?? Date.now(),
							createdAt: (rawData.createdAt as number) ?? Date.now(),
							statement: (rawData.statement as StatementSubscription['statement']) ?? {
								statementId,
								statement: '',
								statementType: StatementType.question,
								creatorId: creator.uid,
								creator,
								parentId: 'top',
								consensus: 0,
							},
							parentId: rawData.parentId as string | undefined,
							statementType: rawData.statementType as StatementType | undefined,
							topParentId: rawData.topParentId as string | undefined,
						} as StatementSubscription;
					}

					const { role } = statementSubscription;

					//@ts-ignore
					if (role === 'statement-creator') {
						statementSubscription.role = Role.admin;
					} else if (role === undefined) {
						statementSubscription.role = Role.unsubscribed;
						console.info('Role is undefined. Setting role to unsubscribed');
					}

					dispatch(setStatementSubscription(statementSubscription));
				} catch (error) {
					logError(error, { operation: 'listenToStatementSubscription.onSnapshot' });
				}
			},
			(error) => {
				// Prevent infinite loops by only handling the error once
				if (errorHandled) return;
				errorHandled = true;

				// Handle permission errors more gracefully
				const err = error as { code?: string };
				if (err?.code === 'permission-denied') {
					// Permission denied is expected for some users, handle silently
					if (setHasSubscription) setHasSubscription(false);
					// Unsubscribe immediately to prevent repeated error callbacks
					unsubscribeFn();
				} else {
					logError(error, { operation: 'listenToStatementSubscription.errorHandler', statementId });
				}
			},
		);

		// Store the actual unsubscribe function (closure captures the variable binding,
		// so the error handler above will always call the current value)
		unsubscribeFn = listener;

		return listener;
	} catch (error) {
		logError(error, { operation: 'statements.listenToStatements.unknown' });

		return () => {};
	}
};

export const listenToStatement = (
	statementId: string | undefined,
	setIsStatementNotFound?: React.Dispatch<React.SetStateAction<boolean>>,
): Unsubscribe => {
	try {
		const dispatch = store.dispatch;
		if (!statementId) throw new Error('Statement id is undefined');
		const statementRef = createStatementRef(statementId);

		const listenerKey = generateListenerKey('statement', 'statement', statementId);

		return createManagedDocumentListener(
			statementRef,
			listenerKey,
			(statementDB) => {
				try {
					if (!statementDB.exists()) {
						if (setIsStatementNotFound) setIsStatementNotFound(true);

						return;
					}
					// Normalize data to remove non-serializable values (like VectorValue embeddings)
					const statement = normalizeStatementData(statementDB.data()) as Statement;

					// The document is here, so clear any earlier not-found verdict.
					// The error callback below sets that flag for transient failures
					// too (a permissions blip during token refresh, say), and without
					// this the page would stay on Page404 until the user navigated.
					if (setIsStatementNotFound) setIsStatementNotFound(false);

					dispatch(setStatement(statement));
				} catch (error) {
					logError(error, { operation: 'statements.listenToStatements.listenToStatement' });
					if (setIsStatementNotFound) setIsStatementNotFound(true);
				}
			},
			(error) => {
				logError(error, {
					operation: 'statements.listenToStatements.listenToStatement',
					metadata: { message: 'Error in statement listener:' },
				});
				if (setIsStatementNotFound) setIsStatementNotFound(true);
			},
		);
	} catch (error) {
		logError(error, { operation: 'statements.listenToStatements.unknown' });
		if (setIsStatementNotFound) setIsStatementNotFound(true);

		return () => {};
	}
};

export const listenToSubStatements = (
	statementId: string | undefined,
	topBottom?: 'top' | 'bottom',
	numberOfOptions?: number,
): Unsubscribe => {
	if (!statementId) {
		logError(new Error('Statement id is undefined'), {
			operation: 'statements.listenToSubStatements',
		});

		return () => {};
	}

	return listenInScopes(statementId, (scopes) =>
		listenToSubStatementsInScopes(scopes, statementId, topBottom, numberOfOptions),
	);
};

const listenToSubStatementsInScopes = (
	scopes: string[] | null,
	statementId: string | undefined,
	topBottom?: 'top' | 'bottom',
	numberOfOptions?: number,
): Unsubscribe => {
	try {
		const dispatch = store.dispatch;
		if (!statementId) throw new Error('Statement id is undefined');
		const statementsRef = createCollectionRef(Collections.statements);

		// Reduce the initial load to 25 items for faster initial loading
		// This should be enough for most use cases while dramatically improving load time
		const descAsc = topBottom === 'top' ? 'desc' : 'asc';

		// Build the base query.
		// Using `in` against an explicit allowlist (instead of `!= document`)
		// because Firestore inequality + orderBy on a different field forces
		// an index scan with poor selectivity (Query Insights flagged a 6.56
		// scan ratio). The allowlist is derived from the StatementType enum.
		// NOTE: do NOT add a server-side `where('hide','==',false)` here.
		// `createStatement` does not set a `hide` field, so new statements have
		// `hide === undefined`; a `hide == false` equality filter would exclude
		// them entirely (Firestore equality skips field-missing docs) and they'd
		// never appear. Hidden docs are filtered downstream by the card
		// selector (which treats undefined as visible); lazy-loading handles the
		// limit window so hidden docs don't starve the list.
		let q = query(
			statementsRef,
			where('parentId', '==', statementId),
			where('statementType', 'in', DISCUSSABLE_STATEMENT_TYPES),
			...(scopes ? [where('accessScope', 'in', scopes)] : []),
			orderBy('createdAt', descAsc),
		);

		// Only add limit if numberOfOptions is provided
		if (numberOfOptions) {
			q = query(q, limit(numberOfOptions));
		}

		const listenerKey = generateListenerKey(
			'sub-statements',
			'statement',
			`${statementId}-${topBottom || 'all'}-${numberOfOptions || 'all'}-${scopes?.join('+') ?? 'host'}`,
		);

		let isFirstCall = true;

		const handleSnapshot = (statementsDB: QuerySnapshot): void => {
			// For the first call, batch process all statements at once
			if (isFirstCall) {
				const startStatements: Statement[] = [];

				statementsDB.forEach((doc) => {
					// Normalize data to remove non-serializable values (like VectorValue embeddings)
					const statement = normalizeStatementData(doc.data()) as Statement;
					startStatements.push(statement);
				});

				// Dispatch all statements at once instead of individually
				if (startStatements.length > 0) {
					dispatch(setStatements(startStatements));
				}

				isFirstCall = false;
			} else {
				// After initial load, handle individual changes
				const changes = statementsDB.docChanges();

				// When using a limited query, "removed" events may be window shifts
				// (doc pushed out of the limit window by a new doc), not actual deletions.
				// A removal with no addition in the same batch is a deletion; one with an
				// addition is checked against the server before its card is dropped.
				const hasAdditions = numberOfOptions ? changes.some((c) => c.type === 'added') : false;
				const removalsToConfirm: string[] = [];

				changes.forEach((change) => {
					// Normalize data to remove non-serializable values (like VectorValue embeddings)
					const statement = normalizeStatementData(change.doc.data()) as Statement;

					if (change.type === 'added') {
						dispatch(setStatement(statement));
					} else if (change.type === 'modified') {
						dispatch(setStatement(statement));
					} else if (change.type === 'removed') {
						// With additions in the same batch it may be a window shift, or a
						// real delete (a merge deletes and adds at once): ask the server.
						if (hasAdditions) {
							removalsToConfirm.push(statement.statementId);
						} else {
							dispatch(deleteStatement(statement.statementId));
						}
					}
				});

				if (removalsToConfirm.length > 0) {
					void dropStatementsDeletedOnServer(removalsToConfirm);
				}
			}
		};

		// Head start: a bounded read of the first 10 reaches Redux before the full
		// listener snapshot. Pointless when the live query is already that small.
		// Also skipped when the key is already registered: the managed listener then
		// ignores our handler, and the head start would overwrite fresher state.
		const needsHeadStart =
			(!numberOfOptions || numberOfOptions > FIREBASE.FIRST_LOAD_LIMIT) &&
			!listenerManager.hasListener(listenerKey);
		const firstLoad = needsHeadStart
			? firstLoadThenListen({
					queryRef: q,
					onSnapshotNext: handleSnapshot,
					onFirstDocs: (docs) => {
						dispatch(setStatements(docs.map((d) => normalizeStatementData(d.data()) as Statement)));
					},
					operation: 'statements.listenToSubStatements',
				})
			: null;

		const unsubscribe = createManagedCollectionListener(
			q,
			listenerKey,
			firstLoad ? firstLoad.onNext : handleSnapshot,
			(error) =>
				logError(error, {
					operation: 'statements.listenToStatements.unknown',
					metadata: { message: 'Error in sub-statements listener:' },
				}),
			'query',
		);

		return () => {
			firstLoad?.cancel();
			unsubscribe();
		};
	} catch (error) {
		logError(error, { operation: 'statements.listenToStatements.unknown' });

		return () => {};
	}
};

/**
 * Fetch older sub-statements for lazy loading (one-time query, not a listener).
 * Returns the fetched statements and whether there are more to load.
 */
export async function fetchOlderSubStatements(
	statementId: string,
	oldestCreatedAt: number,
	batchSize = 30,
): Promise<{ statements: Statement[]; hasMore: boolean }> {
	try {
		const statementsRef = createCollectionRef(Collections.statements);
		const scopes = await childListScopes(statementId);

		// Query for messages older than the oldest loaded one.
		// Using desc order so startAfter gives us messages with createdAt < oldestCreatedAt.
		// Note: A composite index on (parentId ASC, createdAt DESC) may be required.
		const q = query(
			statementsRef,
			where('parentId', '==', statementId),
			...(scopes ? [where('accessScope', 'in', scopes)] : []),
			orderBy('createdAt', 'desc'),
			startAfter(oldestCreatedAt),
			limit(batchSize + 1),
		);

		const snapshot = await getDocs(q);
		const statements: Statement[] = [];

		snapshot.forEach((doc) => {
			const statement = normalizeStatementData(doc.data()) as Statement;
			// Filter out document and paragraph (body content) types client-side
			if (
				statement.statementType !== StatementType.document &&
				statement.statementType !== StatementType.paragraph
			) {
				statements.push(statement);
			}
		});

		const hasMore = statements.length > batchSize;
		const resultStatements = hasMore ? statements.slice(0, batchSize) : statements;

		if (resultStatements.length > 0) {
			store.dispatch(setStatements(resultStatements));
		}

		return { statements: resultStatements, hasMore };
	} catch (error) {
		logError(error, {
			operation: 'statements.fetchOlderSubStatements',
			statementId,
			metadata: { oldestCreatedAt, batchSize },
		});

		return { statements: [], hasMore: false };
	}
}

/**
 * Live listener on the newest `pageSize` subscriptions of a space. Older ones
 * are fetched on demand with `loadMembersPage` (membership/membersPage.ts).
 */
export const listenToMembers =
	(dispatch: AppDispatch) =>
	(statementId: string, pageSize: number = FIREBASE.QUERY_LIMIT_MAX) => {
		try {
			const q = membersOfStatementQuery(statementId, limit(pageSize));

			const listenerKey = generateListenerKey('members', 'statement', statementId);

			return createManagedCollectionListener(
				q,
				listenerKey,
				(subsDB) => {
					subsDB.docChanges().forEach((change) => {
						const member = change.doc.data() as StatementSubscription;
						if (change.type === 'added') {
							dispatch(setMembership(member));
						}

						if (change.type === 'modified') {
							dispatch(setMembership(member));
						}

						if (change.type === 'removed') {
							dispatch(removeMembership(member.statementsSubscribeId));
						}
					});
				},
				(error) => {
					// Expected for the author of an answer: only its hosts see who follows it.
					if ((error as { code?: string })?.code === 'permission-denied') return;
					logError(error, {
						operation: 'statements.listenToStatements.listenToMembers',
						statementId,
						metadata: { message: 'Error in members listener:' },
					});
				},
				'query',
			);
		} catch (error) {
			logError(error, { operation: 'statements.listenToStatements.unknown' });

			return () => {};
		}
	};

export function listenToAllSubStatements(statementId: string, numberOfLastMessages = 7) {
	return listenInScopes(statementId, (scopes) =>
		listenToAllSubStatementsInScopes(scopes, statementId, numberOfLastMessages),
	);
}

function listenToAllSubStatementsInScopes(
	scopes: string[],
	statementId: string,
	numberOfLastMessages: number,
) {
	try {
		if (numberOfLastMessages > 25) numberOfLastMessages = 25;
		if (!statementId) throw new Error('Statement id is undefined');

		const statementsRef = createCollectionRef(Collections.statements);
		const q = query(
			statementsRef,
			where('topParentId', '==', statementId),
			where('accessScope', 'in', scopes),
			where('statementId', '!=', statementId),
			orderBy('createdAt', 'desc'),
			limit(numberOfLastMessages),
		);

		const listenerKey = generateListenerKey(
			'all-sub-statements',
			'statement',
			`${statementId}-${numberOfLastMessages}-${scopes.join('+')}`,
		);

		return createManagedCollectionListener(
			q,
			listenerKey,
			(statementsDB) => {
				statementsDB.docChanges().forEach((change) => {
					const data = change.doc.data();
					const docId = change.doc.id;

					// Use safeParse to get detailed validation information
					const result = safeParse(StatementSchema, data);

					if (!result.success) {
						// Get flattened error messages for easier reading
						const flatErrors = flatten(result.issues);

						logError(new Error('Statement validation error'), {
							operation: 'statements.listenToAllSubStatements.validation',
							statementId: docId,
							metadata: {
								dataType: typeof data,
								flatErrors,
								issues: result.issues.map((issue, index) => ({
									issueNumber: index + 1,
									kind: issue.kind,
									type: issue.type,
									input: issue.input,
									expected: issue.expected,
									received: issue.received,
									message: issue.message,
									path: issue.path?.map((p) => p.key).join('.'),
									requirement: issue.requirement,
								})),
							},
						});

						return;
					}

					// Successfully parsed
					const statement = result.output;

					if (statement.statementId === statementId) return;

					switch (change.type) {
						case 'added':
						case 'modified':
							store.dispatch(setStatement(statement));
							break;
						case 'removed':
							store.dispatch(deleteStatement(statement.statementId));
							break;
					}
				});
			},
			(error) =>
				logError(error, {
					operation: 'statements.listenToStatements.unknown',
					metadata: { message: 'Error in all sub-statements listener:' },
				}),
			'query',
		);
	} catch (error) {
		logError(error, { operation: 'statements.listenToStatements.unknown' });

		return (): void => {
			return;
		};
	}
}

// Maximum number of descendants to load at once for performance
const MAX_DESCENDANTS_LIMIT = 200;

export function listenToAllDescendants(statementId: string): Unsubscribe {
	return listenInScopes(statementId, (scopes) =>
		listenToAllDescendantsInScopes(scopes, statementId),
	);
}

function listenToAllDescendantsInScopes(scopes: string[], statementId: string): Unsubscribe {
	try {
		const statementsRef = createCollectionRef(Collections.statements);
		// Query ONLY for questions, groups, and options (not any other types)
		// Wrap in and() as required by Firestore for composite filters
		// Added limit to prevent loading too many documents at once
		const q = query(
			statementsRef,
			and(
				where('parents', 'array-contains', statementId),
				where('accessScope', 'in', scopes),
				or(
					where('statementType', '==', StatementType.question),
					where('statementType', '==', StatementType.group),
					where('statementType', '==', StatementType.option),
				),
			),
			orderBy('createdAt', 'desc'),
			limit(MAX_DESCENDANTS_LIMIT),
		);

		const listenerKey = generateListenerKey(
			'all-descendants',
			'statement',
			`${statementId}-${scopes.join('+')}`,
		);

		// Use batched updates for better performance
		let isFirstBatch = true;
		const statements: Statement[] = [];
		let loadedCount = 0;

		return createManagedCollectionListener(
			q,
			listenerKey,
			(statementsDB) => {
				if (isFirstBatch) {
					// Process the initial batch of statements all at once
					statementsDB.forEach((doc) => {
						try {
							const statement = parse(StatementSchema, normalizeStatementData(doc.data()));
							statements.push(statement);
							loadedCount++;
						} catch (error) {
							logError(error, {
								operation: 'listenToAllDescendants.parseInitial',
								statementId: doc.id,
								metadata: {
									parentStatementId: statementId,
									loadedCount,
								},
							});
						}
					});

					// Dispatch all statements at once instead of one by one
					if (statements.length > 0) {
						store.dispatch(setStatements(statements));
						console.info(
							`[listenToAllDescendants] Loaded ${statements.length} descendants for statement ${statementId}`,
						);
					}

					isFirstBatch = false;
				} else {
					// After initial load, process changes individually
					const changes = statementsDB.docChanges();

					changes.forEach((change) => {
						try {
							const statement = parse(StatementSchema, normalizeStatementData(change.doc.data()));

							if (change.type === 'added' || change.type === 'modified') {
								store.dispatch(setStatement(statement));
							} else if (change.type === 'removed') {
								store.dispatch(deleteStatement(statement.statementId));
							}
						} catch (error) {
							logError(error, {
								operation: 'listenToAllDescendants.processChange',
								statementId: change.doc.id,
								metadata: {
									parentStatementId: statementId,
									changeType: change.type,
									loadedCount,
								},
							});
						}
					});
				}
			},
			(error) => {
				logError(error, {
					operation: 'listenToAllDescendants.listener',
					metadata: {
						parentStatementId: statementId,
						loadedCount,
					},
				});
			},
			'query',
		);
	} catch (error) {
		logError(error, {
			operation: 'listenToAllDescendants.setup',
			metadata: { parentStatementId: statementId },
		});

		return (): void => {
			return;
		};
	}
}

/**
 * Listen to ALL descendant types for the tree view (no statementType filter).
 * Unlike listenToAllDescendants which filters by question/group/option,
 * this loads all types including plain statements (chat messages).
 */
export function listenToTreeDescendants(
	statementId: string,
	queryLimit = MAX_DESCENDANTS_LIMIT,
): Unsubscribe {
	return listenInScopes(statementId, (scopes) =>
		listenToTreeDescendantsInScopes(scopes, statementId, queryLimit),
	);
}

function listenToTreeDescendantsInScopes(
	scopes: string[],
	statementId: string,
	queryLimit: number,
): Unsubscribe {
	try {
		const statementsRef = createCollectionRef(Collections.statements);
		const q = query(
			statementsRef,
			where('parents', 'array-contains', statementId),
			where('accessScope', 'in', scopes),
			orderBy('createdAt', 'desc'),
			limit(queryLimit),
		);

		const listenerKey = generateListenerKey(
			'tree-descendants',
			'statement',
			`${statementId}-${scopes.join('+')}`,
		);

		let isFirstBatch = true;
		const statementsArr: Statement[] = [];
		let loadedCount = 0;

		return createManagedCollectionListener(
			q,
			listenerKey,
			(statementsDB) => {
				if (isFirstBatch) {
					statementsDB.forEach((doc) => {
						const stmt = normalizeStatementData(doc.data()) as Statement;
						statementsArr.push(stmt);
						loadedCount++;
					});

					if (statementsArr.length > 0) {
						store.dispatch(setStatements(statementsArr));
						console.info(
							`[listenToTreeDescendants] Loaded ${statementsArr.length} descendants for statement ${statementId}`,
						);
					}

					isFirstBatch = false;
				} else {
					const changes = statementsDB.docChanges();

					// Window-shift protection: this is a limited query (queryLimit
					// docs, ordered by createdAt desc). When a doc gets pushed out
					// of the window by a newer one, Firestore fires a `removed`
					// event for it — but the doc still exists in the database and
					// is still wanted by other concurrent listeners (notably the
					// unlimited listenToSubStatements). Firing deleteStatement
					// here would remove it from Redux even though it's live,
					// causing the "flicker and disappear" symptom on bulk seeds.
					// Only honor a `removed` change when no `added` event in the
					// same batch suggests an actual deletion rather than a shift.
					const hasAdditions = changes.some((c) => c.type === 'added');

					changes.forEach((change) => {
						const stmt = normalizeStatementData(change.doc.data()) as Statement;

						if (change.type === 'added' || change.type === 'modified') {
							store.dispatch(setStatement(stmt));
						} else if (change.type === 'removed' && !hasAdditions) {
							store.dispatch(deleteStatement(stmt.statementId));
						}
					});
				}
			},
			(error) => {
				logError(error, {
					operation: 'listenToTreeDescendants.listener',
					metadata: {
						parentStatementId: statementId,
						loadedCount,
					},
				});
			},
			'query',
		);
	} catch (error) {
		logError(error, {
			operation: 'listenToTreeDescendants.setup',
			metadata: { parentStatementId: statementId },
		});

		return (): void => {
			return;
		};
	}
}

/**
 * Listen to all statements in a discussion tree using topParentId.
 * More reliable than 'parents array-contains' because topParentId is set
 * during statement creation, while the parents array may be missing on
 * older statements.
 */
export function listenToTreeByTopParent(
	topParentId: string,
	queryLimit = MAX_DESCENDANTS_LIMIT,
): Unsubscribe {
	return listenInScopes(topParentId, (scopes) =>
		listenToTreeByTopParentInScopes(scopes, topParentId, queryLimit),
	);
}

function listenToTreeByTopParentInScopes(
	scopes: string[],
	topParentId: string,
	queryLimit: number,
): Unsubscribe {
	try {
		const statementsRef = createCollectionRef(Collections.statements);
		const q = query(
			statementsRef,
			where('topParentId', '==', topParentId),
			where('accessScope', 'in', scopes),
			orderBy('createdAt', 'desc'),
			limit(queryLimit),
		);

		const listenerKey = generateListenerKey(
			'tree-by-top-parent',
			'statement',
			`${topParentId}-${scopes.join('+')}`,
		);

		let isFirstBatch = true;
		const statementsArr: Statement[] = [];

		return createManagedCollectionListener(
			q,
			listenerKey,
			(statementsDB) => {
				if (isFirstBatch) {
					statementsDB.forEach((doc) => {
						try {
							const stmt = normalizeStatementData(doc.data()) as Statement;
							statementsArr.push(stmt);
						} catch (error) {
							logError(error, {
								operation: 'listenToTreeByTopParent.parseInitial',
								statementId: doc.id,
								metadata: { topParentId },
							});
						}
					});

					if (statementsArr.length > 0) {
						store.dispatch(setStatements(statementsArr));
						console.info(
							`[listenToTreeByTopParent] Loaded ${statementsArr.length} statements for tree ${topParentId}`,
						);
					}

					isFirstBatch = false;
				} else {
					const changes = statementsDB.docChanges();

					// See window-shift note in listenToTreeDescendants — the same
					// limited-query window-shift problem applies here. A `removed`
					// event without same-batch additions is treated as a real
					// deletion; with additions it's likely a shift and we leave
					// the doc in Redux for the unlimited listener to manage.
					const hasAdditions = changes.some((c) => c.type === 'added');

					changes.forEach((change) => {
						try {
							const stmt = normalizeStatementData(change.doc.data()) as Statement;

							if (change.type === 'added' || change.type === 'modified') {
								store.dispatch(setStatement(stmt));
							} else if (change.type === 'removed' && !hasAdditions) {
								store.dispatch(deleteStatement(stmt.statementId));
							}
						} catch (error) {
							logError(error, {
								operation: 'listenToTreeByTopParent.processChange',
								statementId: change.doc.id,
								metadata: { topParentId, changeType: change.type },
							});
						}
					});
				}
			},
			(error) => {
				logError(error, {
					operation: 'listenToTreeByTopParent.listener',
					metadata: { topParentId },
				});
			},
			'query',
		);
	} catch (error) {
		logError(error, {
			operation: 'listenToTreeByTopParent.setup',
			metadata: { topParentId },
		});

		return (): void => {
			return;
		};
	}
}

/**
 * Fetch older tree descendants beyond the initial real-time listener.
 * Uses the same `parents array-contains` query but with a cursor.
 */
export async function fetchOlderTreeDescendants(
	statementId: string,
	oldestCreatedAt: number,
	batchSize = 50,
): Promise<{ statements: Statement[]; hasMore: boolean }> {
	try {
		const statementsRef = createCollectionRef(Collections.statements);
		const [scopes] = await scopeChunksOf(statementId);
		const q = query(
			statementsRef,
			where('parents', 'array-contains', statementId),
			where('accessScope', 'in', scopes),
			orderBy('createdAt', 'desc'),
			startAfter(oldestCreatedAt),
			limit(batchSize + 1),
		);

		const snapshot = await getDocs(q);
		const statements: Statement[] = [];

		snapshot.forEach((doc) => {
			try {
				const stmt = parse(StatementSchema, normalizeStatementData(doc.data()));
				statements.push(stmt);
			} catch (error) {
				logError(error, {
					operation: 'fetchOlderTreeDescendants.parse',
					statementId: doc.id,
				});
			}
		});

		const hasMore = statements.length > batchSize;
		const resultStatements = hasMore ? statements.slice(0, batchSize) : statements;

		if (resultStatements.length > 0) {
			store.dispatch(setStatements(resultStatements));
		}

		return { statements: resultStatements, hasMore };
	} catch (error) {
		logError(error, {
			operation: 'fetchOlderTreeDescendants',
			statementId,
			metadata: { oldestCreatedAt, batchSize },
		});

		return { statements: [], hasMore: false };
	}
}
