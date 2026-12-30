import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_REFUSAL, PROPOSAL_ENTRY, RETURNED_KEPT, returnKey } from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { partAt } from '../engine/partAt';
import { proposalRef } from '../proposals/proposalStore';
import { teacherEntry } from '../proposals/teacherCheck';
import { letTextsIn, refreshHands } from '../rating/handOut';
import { roundOf, whyNotRating } from '../rating/rateState';
import { readGame } from '../seats/seatStore';
import { checkRefusal } from './checkGame';

/** The texts she sent back, with the one sent now as the latest. */
function returnedWith({ sent, returnedKeys = [] }: ClassGroupProposal): string[] {
	if (!sent) return returnedKeys;
	const key = returnKey(sent.body);

	return [...returnedKeys.filter((one) => one !== key), key].slice(-RETURNED_KEPT);
}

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
			// The same words sent again stay out until she approves that very item.
			returnedKeys: returnedWith(proposal),
			// An earlier text she let through stays with the class; this one does not.
			...(proposal.approved?.hash === hash ? { approved: FieldValue.delete() } : {}),
		});

		return { refusal: null, game };
	});
	if (done.refusal) return { ok: false, reason: done.refusal };
	const { game } = done;
	// While the sets are dealt or the groups improve, the pool and the hands drop it too.
	if (partAt(game).step.type === 'rate') {
		const at = { round: roundOf(game), now };
		if (!whyNotRating(game)) await letTextsIn(firestore, game, at);
		else await refreshHands(firestore, game, at);
	}

	return { ok: true, seq: game.seq };
}
