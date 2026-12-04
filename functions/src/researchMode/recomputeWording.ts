import { isDeepStrictEqual } from 'node:util';
import type { Firestore, Query, Transaction } from 'firebase-admin/firestore';
import {
	Collections,
	currentWordingIdOf,
	findResearchPlace,
	EvidenceStatus,
	isDiscussedParagraph,
	isDocumentItem,
	isDocumentQuestion,
	isScoredArgument,
	isResearchPart,
	isResearchModeOn,
	isUsedOutsideMode,
	resolveResearchModeAdvanced,
	StatementType,
	type ResearchPlace,
	type Statement,
	UNTESTED_RESEARCH_SCORE,
} from '@freedi/shared-types';
import { carryToImproved } from './carryToImproved';
import { updateReplacement } from './replacement';
import { groupArguments } from './sameArguments';
import { argumentsBelow, partsWithBelow, scoreTree, type StoredVote } from './scoreTree';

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
	collection: Collections,
	statementIds: readonly string[],
): Promise<StoredVote[]> {
	const queries: Query[] = [];
	for (let start = 0; start < statementIds.length; start += IN_LIMIT) {
		queries.push(
			db
				.collection(collection)
				.where('statementId', 'in', statementIds.slice(start, start + IN_LIMIT)),
		);
	}
	const snapshots = await Promise.all(queries.map((query) => transaction.get(query)));

	return snapshots.flatMap(({ docs }) => docs.map((doc) => doc.data() as StoredVote));
}

/** Score the wording, then see what that means for its paragraph. */
export async function recomputeWording(db: Firestore, statementId: string): Promise<void> {
	const place = await findPlace(db, statementId);
	if (!place || isDocumentItem(place.wording)) return;

	// A replaced wording keeps its last numbers
	if (!place.isEarlier) await rescoreWording(db, place);
	await carryToImproved(db, place);
	// Answers compete; none of them is a text to replace
	if (!isDocumentQuestion(place.paragraph)) await updateReplacement(db, place);
}

function idOf({ statementId }: Statement): string {
	return statementId;
}

async function groupsUnder(
	rootIds: readonly string[],
	all: readonly Statement[],
): Promise<Map<string, string>> {
	const found = await Promise.all(rootIds.map((rootId) => groupArguments(rootId, all)));

	return new Map(found.flatMap((groups) => [...groups]));
}

/** Its premises and consequences with what is below them; other wordings may share them. */
async function partsOf(
	db: Firestore,
	transaction: Transaction,
	wordingId: string,
): Promise<Statement[]> {
	const statements = db.collection(Collections.statements);
	const found = await transaction.get(
		statements.where('researchPartOf', 'array-contains', wordingId),
	);
	const parts = found.docs.map((doc) => doc.data() as Statement);
	const below = await Promise.all(
		parts.map(({ statementId }) =>
			transaction.get(
				statements
					.where('parents', 'array-contains', statementId)
					.where('statementType', '==', StatementType.evidence),
			),
		),
	);

	return [...parts, ...below.flatMap(({ docs }) => docs.map((doc) => doc.data() as Statement))];
}

/**
 * Score a wording and every argument under it, from what is stored now. The
 * whole tree at once, in a transaction, so two updates together end right.
 * Writes only what changed; running it again changes nothing.
 */
async function rescoreWording(db: Firestore, place: ResearchPlace): Promise<void> {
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

		const ownTree = below.docs.map((doc) => doc.data() as Statement);
		const liveArguments = argumentsBelow(wordingId, ownTree);
		const parts = partsWithBelow(wordingId, await partsOf(db, transaction, wordingId));
		const [evaluations, examinations] = await Promise.all([
			votesOn(db, transaction, Collections.evaluations, [wordingId]),
			votesOn(
				db,
				transaction,
				Collections.researchExaminations,
				[...liveArguments, ...parts].map(({ statementId }) => statementId),
			),
		]);
		const { score, validities } = scoreTree(
			wordingId,
			liveArguments,
			{ evaluations, examinations },
			refutationWeight,
			await groupsUnder(
				[wordingId, ...parts.filter(isResearchPart).map(idOf)],
				[...liveArguments, ...parts],
			),
			parts,
		);

		for (const argument of [...liveArguments, ...parts]) {
			const researchValidity = validities.get(argument.statementId);
			if (isDeepStrictEqual(researchValidity, argument.researchValidity)) continue;
			transaction.update(statements.doc(argument.statementId), { researchValidity });
		}
		if (!isDeepStrictEqual(score, (wordingSnap.data() as Statement).researchScore)) {
			transaction.update(wordingSnap.ref, { researchScore: score });
		}
	});
}

async function evidenceBelow(db: Firestore, wordingId: string): Promise<Statement[]> {
	const snapshot = await db
		.collection(Collections.statements)
		.where('parents', 'array-contains', wordingId)
		.where('statementType', '==', StatementType.evidence)
		.get();

	return snapshot.docs.map((doc) => doc.data() as Statement);
}

export async function liveArgumentsOf(db: Firestore, wordingId: string): Promise<Statement[]> {
	return argumentsBelow(wordingId, await evidenceBelow(db, wordingId));
}

/** Arguments of a wording still without the AI's numbers (a crash, or the mode was off). */
export async function unscoredArguments(db: Firestore, wordingId: string): Promise<Statement[]> {
	return (await evidenceBelow(db, wordingId)).filter(
		(argument) =>
			isScoredArgument(argument) &&
			argument.hide !== true &&
			argument.evidenceStatus !== EvidenceStatus.scored,
	);
}

/** Every wording of a document that takes part; see ResearchModeJob.admitProposals. */
export async function wordingsOf(
	db: Firestore,
	documentId: string,
	admitProposals: boolean,
): Promise<string[]> {
	const statements = db.collection(Collections.statements);
	const childrenOf = async (parentId: string): Promise<Statement[]> =>
		(await statements.where('parentId', '==', parentId).get()).docs.map((doc) => ({
			...(doc.data() as Statement),
			statementId: doc.id,
		}));
	const document = (await statements.doc(documentId).get()).data();
	if (!isResearchModeOn(document?.signSettings)) return [];

	const wordings: string[] = [];
	const paragraphs = (await childrenOf(documentId)).filter(
		(child) => isDiscussedParagraph(child) || (isDocumentQuestion(child) && child.hide !== true),
	);
	for (const paragraph of paragraphs) {
		const { statementId } = paragraph;
		// The waiting period does not run while the mode is off
		if (admitProposals) {
			const state = db.collection(Collections.researchReplacements).doc(statementId);
			if ((await state.get()).exists) await state.update({ accruedMs: 0, runningSince: null });
		}
		if (!isDocumentQuestion(paragraph)) wordings.push(statementId);
		const proposals = (await childrenOf(statementId)).filter(
			(child) =>
				child.statementType === StatementType.option &&
				(child.hide !== true || currentWordingIdOf(paragraph) === child.statementId) &&
				!isUsedOutsideMode(paragraph, child),
		);
		for (const proposal of proposals) {
			if (proposal.researchScore === undefined) {
				// Used or dropped by a replacement before the mode
				const { promotedToVersion, forVersion } = proposal.versionControl ?? {};
				if (!admitProposals || promotedToVersion || forVersion) continue;
				await statements
					.doc(proposal.statementId)
					.update({ researchScore: UNTESTED_RESEARCH_SCORE });
			}
			wordings.push(proposal.statementId);
		}
	}

	return wordings;
}
