import type { Firestore } from 'firebase-admin/firestore';
import type {
	ClassNeedsGame,
	Coverage,
	ProposalBody,
	ProposalCheckResult,
} from '@freedi/shared-types';
import { proposalCheckOf, proposalFormOf } from '../seams/resolve';
import { proposalRef } from './proposalStore';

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
	// Fields as a whole: a deep merge would keep the coverage of needs that are gone.
	await proposalRef(firestore, tableId).set(
		{ mainId: game.mainId, tableId, check },
		{ mergeFields: ['mainId', 'tableId', 'check'] },
	);

	return coverage;
}
