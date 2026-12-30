import type { Firestore } from 'firebase-admin/firestore';
import { getRandomUID, isReturned, returnKey } from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	ClassRatingPool,
	RatingPoolEntry,
	SentProposal,
} from '@freedi/shared-types';
import { proposalsOf } from '../proposals/proposalStore';
import { isApproved, teacherChecks } from '../proposals/teacherCheck';
import { NO_POOL, poolRef } from './ratingStore';

/**
 * Which texts the class rates. Every text of a group that was ever in play keeps one opaque
 * key, found again by the text's hash: a text that changes gets a new key and starts with no
 * ratings; the same text sent again, or a hidden one put back, finds its ratings.
 */

/**
 * The text of a group that may be rated now: sent, not hidden, not "not a proposal yet", and in
 * a game with the teacher's check, let through by her.
 */
export function playableOf(
	proposal: ClassGroupProposal,
	teacherCheck = false,
): SentProposal | null {
	const { sent, hiddenAt } = proposal;
	if (teacherCheck && !isApproved(proposal)) return null;

	return sent && hiddenAt === undefined && !isReturned(proposal) ? sent : null;
}

/**
 * A group's entries after a look at its proposal. A returned text leaves in play what was
 * in play before it (IA 6.1): the class goes on rating the last text that entered. So does a
 * text the teacher has not let through; one she sends back leaves the class at once.
 */
function entriesOf(
	proposal: ClassGroupProposal,
	before: readonly RatingPoolEntry[],
	newKey: () => string,
	teacherCheck: boolean,
): RatingPoolEntry[] {
	const { tableId, hiddenAt, sent } = proposal;
	const playable = playableOf(proposal, teacherCheck);
	if (!playable) {
		if (teacherCheck && hiddenAt === undefined) {
			// The text she approved earlier plays on, also after it was hidden and put back.
			// Unless she sent back the same words since, with only a sign or a space changed.
			const { approved, returnedKeys = [] } = proposal;
			const plays = before.find(({ hash }) => hash === approved?.hash);
			if (plays && returnedKeys.includes(returnKey(plays.body))) {
				return before.map((entry) => ({ ...entry, active: false }));
			}
			if (plays) {
				return before.map((entry) => ({ ...entry, active: entry.hash === approved?.hash }));
			}

			return before.map((entry) =>
				entry.hash === sent?.hash && isReturned(proposal) ? { ...entry, active: false } : entry,
			);
		}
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
	teacherCheck = false,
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
			teacherCheck,
		),
	);

	return { proposals: [...orphans, ...synced], syncedAt: now };
}

/** Brings the pool up to the proposals as they are, and returns it. May run at any time. */
export async function syncPool(
	firestore: Firestore,
	game: Pick<ClassNeedsGame, 'mainId' | 'plan'>,
	now: number,
): Promise<ClassRatingPool> {
	const ref = poolRef(firestore, game.mainId);

	return firestore.runTransaction(async (tx) => {
		// Read together with the pool: a sync that started earlier never writes back what was
		// taken out since.
		const [proposals, snap] = await Promise.all([
			tx.get(proposalsOf(firestore, game.mainId)),
			tx.get(ref),
		]);
		const stored = (snap.data() as ClassRatingPool | undefined) ?? NO_POOL;
		const pool = syncedPool(
			stored,
			proposals.docs.map((doc) => doc.data() as ClassGroupProposal),
			now,
			getRandomUID,
			teacherChecks(game),
		);
		tx.set(ref, pool);

		return pool;
	});
}
