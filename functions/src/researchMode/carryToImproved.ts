/** A critique that came after an improved wording was written is asked on that one too. */
import { randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import {
	carryCritiques,
	Collections,
	critiquesToCarry,
	EvidenceStatus,
	isEarlierWording,
	StatementType,
	type ResearchModeJob,
	type ResearchPlace,
	type Statement,
} from '@freedi/shared-types';

/** Wordings that improve it, and those that improve them. */
export function improvedFrom(wordingId: string, options: readonly Statement[]): Statement[] {
	const found = new Map<string, Statement>();
	const queue = [wordingId];
	for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
		for (const option of options) {
			const { statementId, researchImprovesOn } = option;
			if (researchImprovesOn !== id || statementId === wordingId || found.has(statementId))
				continue;
			found.set(statementId, option);
			queue.push(statementId);
		}
	}

	return [...found.values()];
}

/** Only what stands: an unexamined critique came along when the wording was written, or waits here. */
function standing(wordingId: string, below: readonly Statement[]): Statement[] {
	return critiquesToCarry(wordingId, below).filter(
		({ researchValidity }) => (researchValidity?.stands ?? 0) > 0.5,
	);
}

/** One that is there already, answered or withdrawn too, is not asked again. */
export async function carryToImproved(db: Firestore, place: ResearchPlace): Promise<void> {
	const { paragraph, documentId, wording, isEarlier } = place;
	if (isEarlier) return;
	const statements = db.collection(Collections.statements);
	const wordingId = wording.statementId;

	const options = await statements
		.where('parentId', '==', paragraph.statementId)
		.where('statementType', '==', StatementType.option)
		.get();
	const improved = improvedFrom(
		wordingId,
		options.docs.map((doc) => doc.data() as Statement),
	).filter(
		({ statementId, hide, researchScore }) =>
			hide !== true && researchScore !== undefined && !isEarlierWording(paragraph, statementId),
	);
	if (improved.length === 0) return;

	await db.runTransaction(async (transaction) => {
		const below = await transaction.get(
			statements
				.where('parents', 'array-contains', wordingId)
				.where('statementType', '==', StatementType.evidence),
		);
		const originals = standing(
			wordingId,
			below.docs.map((doc) => doc.data() as Statement),
		);
		const parents = [...new Set([...(paragraph.parents ?? []), documentId, paragraph.statementId])];
		const now = Date.now();
		const copies = improved.flatMap(({ statementId }) =>
			carryCritiques(originals, { statementId, parents }, now),
		);
		const stored = await Promise.all(
			copies.map(({ statementId }) => transaction.get(statements.doc(statementId))),
		);
		const missing = copies.filter((_, index) => !stored[index].exists);

		for (const copy of missing) {
			transaction.set(statements.doc(copy.statementId), copy);
			const isPending = copy.evidenceStatus === EvidenceStatus.pending;
			const job: ResearchModeJob = {
				kind: isPending ? 'argument' : 'wording',
				targetId: isPending ? copy.statementId : copy.parentId,
				requestedAt: now,
				requestId: randomUUID(),
			};
			transaction.set(
				db.collection(Collections.researchModeJobs).doc(`${job.kind}--${job.targetId}`),
				job,
			);
		}
	});
}
