import type { Firestore } from 'firebase-admin/firestore';
import { getRandomUID, isReturned } from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	ClassRatingPool,
	RatingPoolEntry,
	SentProposal,
} from '@freedi/shared-types';
import { readProposals } from '../proposals/proposalStore';
import { NO_POOL, poolRef } from './ratingStore';

/**
 * Which texts the class rates. Every text of a group that was ever in play keeps one opaque
 * key, found again by the text's hash: a text that changes gets a new key and starts with no
 * ratings; the same text sent again, or a hidden one put back, finds its ratings.
 */

/** The text of a group that may be rated now: sent, not hidden, not "not a proposal yet". */
export function playableOf(proposal: ClassGroupProposal): SentProposal | null {
	const { sent, hiddenAt } = proposal;

	return sent && hiddenAt === undefined && !isReturned(proposal) ? sent : null;
}

/**
 * A group's entries after a look at its proposal. A returned text leaves in play what was
 * in play before it (IA 6.1): the class goes on rating the last text that entered.
 */
function entriesOf(
	proposal: ClassGroupProposal,
	before: readonly RatingPoolEntry[],
	newKey: () => string,
): RatingPoolEntry[] {
	const { tableId, hiddenAt } = proposal;
	const playable = playableOf(proposal);
	if (!playable) {
		const stays = hiddenAt === undefined && isReturned(proposal);

		return stays ? [...before] : before.map((entry) => ({ ...entry, active: false }));
	}
	const known = before.some(({ hash }) => hash === playable.hash);
	const entries = before.map((entry) => ({ ...entry, active: entry.hash === playable.hash }));
	if (known) return entries;
	const { hash, version, body } = playable;

	return [
		...entries,
		{
			key: newKey(),
			tableId,
			hash,
			version,
			body,
			active: true,
			...(before.length > 0 ? { improved: true } : {}),
		},
	];
}

/** The pool as the proposals stand now. Pure. */
export function syncedPool(
	pool: ClassRatingPool,
	proposals: readonly ClassGroupProposal[],
	now: number,
	newKey: () => string = getRandomUID,
): ClassRatingPool {
	const tableIds = new Set(proposals.map(({ tableId }) => tableId));
	const orphans = pool.proposals
		.filter(({ tableId }) => !tableIds.has(tableId))
		.map((entry) => ({ ...entry, active: false }));
	const synced = proposals.flatMap((proposal) =>
		entriesOf(
			proposal,
			pool.proposals.filter(({ tableId }) => tableId === proposal.tableId),
			newKey,
		),
	);

	return { proposals: [...orphans, ...synced], syncedAt: now };
}

/** Brings the pool up to the proposals as they are, and returns it. May run at any time. */
export async function syncPool(
	firestore: Firestore,
	{ mainId }: Pick<ClassNeedsGame, 'mainId'>,
	now: number,
): Promise<ClassRatingPool> {
	const proposals = await readProposals(firestore, mainId);
	const ref = poolRef(firestore, mainId);

	return firestore.runTransaction(async (tx) => {
		const stored = ((await tx.get(ref)).data() as ClassRatingPool | undefined) ?? NO_POOL;
		const pool = syncedPool(stored, proposals, now);
		tx.set(ref, pool);

		return pool;
	});
}
