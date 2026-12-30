import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_REFUSAL, PROPOSAL_ENTRY } from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { proposalRef } from '../proposals/proposalStore';
import { teacherEntry } from '../proposals/teacherCheck';
import { letTextsIn } from '../rating/handOut';
import { roundOf, whyNotRating } from '../rating/rateState';
import { readGame } from '../seats/seatStore';
import { checkRefusal } from './checkGame';

/** The teacher sends a group's proposal, the one she read, back to it. */
export async function returnProposal(
	firestore: Firestore,
	{ mainId, tableId, now }: { mainId: string; tableId: string; now: number },
	hash: string,
): Promise<ClassNeedsResponse> {
	const ref = proposalRef(firestore, tableId);
	const done = await firestore.runTransaction(async (tx) => {
		const [game, snap] = await Promise.all([readGame(tx, firestore, mainId), tx.get(ref)]);
		const proposal = snap.data() as ClassGroupProposal | undefined;
		if (proposal?.mainId !== mainId) {
			throw new ClassroomError('not-found', 'This group has no proposal');
		}
		const refusal =
			checkRefusal(game, now) ?? (proposal.sent?.hash === hash ? null : NEEDS_REFUSAL.textChanged);
		if (refusal) return { refusal, game };
		tx.update(ref, {
			entry: teacherEntry(hash, PROPOSAL_ENTRY.returned, now),
			// An earlier text she let through stays with the class; this one does not.
			...(proposal.approved?.hash === hash ? { approved: FieldValue.delete() } : {}),
		});

		return { refusal: null, game };
	});
	if (done.refusal) return { ok: false, reason: done.refusal };
	const { game } = done;
	if (!whyNotRating(game)) await letTextsIn(firestore, game, { round: roundOf(game), now });

	return { ok: true, seq: game.seq };
}
