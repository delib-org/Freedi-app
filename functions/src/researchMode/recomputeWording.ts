import { isDeepStrictEqual } from 'node:util';
import type { Firestore, Query, Transaction } from 'firebase-admin/firestore';
import {
	Collections,
	findResearchPlace,
	isDiscussedParagraph,
	resolveResearchModeAdvanced,
	StatementType,
	type ResearchPlace,
	type Statement,
} from '@freedi/shared-types';
import { argumentsBelow, scoreTree, type StoredVote } from './scoreTree';

/** Firestore's limit on the values of one `in` filter. */
const IN_LIMIT = 30;

export async function findPlace(db: Firestore, statementId: string): Promise<ResearchPlace | null> {
	return findResearchPlace(
		async (id) =>
			(await db.collection(Collections.statements).doc(id).get()).data() as Statement | undefined,
		statementId,
	);
}

async function votesOn(
	db: Firestore,
	transaction: Transaction,
	statementIds: readonly string[],
): Promise<StoredVote[]> {
	const queries: Query[] = [];
	for (let start = 0; start < statementIds.length; start += IN_LIMIT) {
		queries.push(
			db
				.collection(Collections.evaluations)
				.where('statementId', 'in', statementIds.slice(start, start + IN_LIMIT)),
		);
	}
	const snapshots = await Promise.all(queries.map((query) => transaction.get(query)));

	return snapshots.flatMap(({ docs }) => docs.map((doc) => doc.data() as StoredVote));
}

/**
 * Score a wording and every argument under it, from what is stored now. The
 * whole tree at once, in a transaction, so two updates together end right.
 * Writes only what changed; running it again changes nothing.
 */
export async function recomputeWording(db: Firestore, statementId: string): Promise<void> {
	const place = await findPlace(db, statementId);
	if (!place) return;

	const { statementId: wordingId } = place.wording;
	const { signSettings } = place.document as { signSettings?: { researchModeAdvanced?: unknown } };
	const { refutationWeight } = resolveResearchModeAdvanced(signSettings?.researchModeAdvanced);
	const statements = db.collection(Collections.statements);

	await db.runTransaction(async (transaction) => {
		const [wordingSnap, below] = await Promise.all([
			transaction.get(statements.doc(wordingId)),
			transaction.get(
				statements
					.where('parents', 'array-contains', wordingId)
					.where('statementType', '==', StatementType.evidence),
			),
		]);
		if (!wordingSnap.exists) return;

		const liveArguments = argumentsBelow(
			wordingId,
			below.docs.map((doc) => doc.data() as Statement),
		);
		const votes = await votesOn(db, transaction, [
			wordingId,
			...liveArguments.map((argument) => argument.statementId),
		]);
		const { score, validities } = scoreTree(wordingId, liveArguments, votes, refutationWeight);

		for (const argument of liveArguments) {
			const researchValidity = validities.get(argument.statementId);
			if (isDeepStrictEqual(researchValidity, argument.researchValidity)) continue;
			transaction.update(statements.doc(argument.statementId), { researchValidity });
		}
		if (!isDeepStrictEqual(score, (wordingSnap.data() as Statement).researchScore)) {
			transaction.update(wordingSnap.ref, { researchScore: score });
		}
	});
}

/** Every wording of a document: when the mode is turned on or its weight changes. */
export async function recomputeDocument(db: Firestore, documentId: string): Promise<void> {
	const childrenOf = async (parentId: string): Promise<Statement[]> =>
		(await db.collection(Collections.statements).where('parentId', '==', parentId).get()).docs.map(
			(doc) => doc.data() as Statement,
		);

	const paragraphs = (await childrenOf(documentId)).filter(isDiscussedParagraph);
	for (const { statementId } of paragraphs) {
		const proposals = (await childrenOf(statementId)).filter(
			(child) => child.statementType === StatementType.option && child.hide !== true,
		);
		for (const wording of [statementId, ...proposals.map((proposal) => proposal.statementId)]) {
			await recomputeWording(db, wording);
		}
	}
}
