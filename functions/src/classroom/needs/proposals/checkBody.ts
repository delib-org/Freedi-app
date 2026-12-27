import type { Firestore } from 'firebase-admin/firestore';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	Coverage,
	ProposalBody,
	ProposalCheckResult,
} from '@freedi/shared-types';
import { proposalCheckOf, proposalFormOf } from '../seams/resolve';
import { proposalRef } from './proposalStore';

/** A check that started earlier and answered later never takes the place of a newer one. */
function showCheck(
	firestore: Firestore,
	mainId: string,
	tableId: string,
	check: ProposalCheckResult,
): Promise<void> {
	const ref = proposalRef(firestore, tableId);

	return firestore.runTransaction(async (tx) => {
		const shown = ((await tx.get(ref)).data() as ClassGroupProposal | undefined)?.check;
		if (shown && shown.needsVersion === check.needsVersion && shown.checkedAt > check.checkedAt) {
			return;
		}
		// Fields as a whole: a deep merge would keep the coverage of needs that are gone.
		tx.set(ref, { mainId, tableId, check }, { mergeFields: ['mainId', 'tableId', 'check'] });
	});
}

/** Checks a body against the class's needs, and shows the answer to its group. Null when none came. */
export async function checkBody(
	firestore: Firestore,
	game: ClassNeedsGame,
	{ tableId, body, now }: { tableId: string; body: ProposalBody; now: number },
): Promise<Coverage | null> {
	const coverage = await proposalCheckOf(game).check({ firestore, game, now }, body);
	if (!coverage) return null;
	const check: ProposalCheckResult = {
		hash: proposalFormOf(game).hashOf(body),
		body,
		coverage,
		checkedAt: now,
		needsVersion: game.needsVersion,
	};
	await showCheck(firestore, game.mainId, tableId, check);

	return coverage;
}
