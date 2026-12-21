import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_PEN_IDLE_MS, NEEDS_REFUSAL } from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsResponse, ClassTable } from '@freedi/shared-types';
import { tableRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { proposalRef } from '../proposals/proposalStore';
import { readGame } from '../seats/seatStore';
import { assertMember, whyNotWriting } from './groupAtWork';

/**
 * The one pen of a group: who holds it writes the group's proposal, the others read. The first
 * who asks gets it; the holder gives it back, the teacher can free it, and a member may take it
 * from a holder who stopped.
 */

export interface PenPress {
	mainId: string;
	tableId: string;
	now: number;
}

/** The table after the press. The same table = nothing to change. */
type PenChange = (table: ClassTable) => ClassTable;

async function changePen(
	firestore: Firestore,
	{ mainId, tableId, now }: PenPress,
	change: PenChange,
): Promise<ClassNeedsResponse> {
	const ref = tableRef(firestore, tableId);

	return firestore.runTransaction(async (tx): Promise<ClassNeedsResponse> => {
		const [game, snap] = await Promise.all([readGame(tx, firestore, mainId), tx.get(ref)]);
		const table = snap.data() as ClassTable | undefined;
		if (!table || table.mainId !== mainId) {
			throw new ClassroomError('not-found', 'This group does not exist');
		}
		const next = change(table);
		if (next !== table) tx.set(ref, { ...next, updatedAt: now });

		return { ok: true, seq: game.seq };
	});
}

function withoutPen(table: ClassTable): ClassTable {
	const freed = { ...table };
	delete freed.writerUid;

	return freed;
}

/** The holder saved nothing for a while: another member may go on writing. */
function isIdle(
	{ writerUid }: ClassTable,
	proposal: ClassGroupProposal | undefined,
	now: number,
): boolean {
	const { draftAt = 0, draftBy } = proposal ?? {};

	// The phone writes the time of a save; one from the future must not hold the pen for ever.
	return draftBy !== writerUid || Math.abs(now - draftAt) >= NEEDS_PEN_IDLE_MS;
}

/**
 * Takes the pen, at the step where groups write. The first to take it opens the group's
 * proposal doc, which the rules then let the holder write.
 */
export function claimPen(
	firestore: Firestore,
	uid: string,
	{ mainId, tableId, now }: PenPress,
): Promise<ClassNeedsResponse> {
	const [penRef, bodyRef] = [tableRef(firestore, tableId), proposalRef(firestore, tableId)];

	return firestore.runTransaction(async (tx): Promise<ClassNeedsResponse> => {
		const [game, tableSnap, bodySnap] = await Promise.all([
			readGame(tx, firestore, mainId),
			tx.get(penRef),
			tx.get(bodyRef),
		]);
		const table = tableSnap.data() as ClassTable | undefined;
		assertMember(table, mainId, uid);
		const refusal = whyNotWriting(game);
		if (refusal) return { ok: false, reason: refusal };
		if (table.writerUid === uid && bodySnap.exists) return { ok: true, seq: game.seq };
		const isTaken = table.writerUid && table.writerUid !== uid;
		if (isTaken && !isIdle(table, bodySnap.data() as ClassGroupProposal | undefined, now)) {
			return { ok: false, reason: NEEDS_REFUSAL.penTaken };
		}
		tx.set(penRef, { ...table, writerUid: uid, updatedAt: now });
		tx.set(bodyRef, { mainId, tableId, draftAt: now, draftBy: uid }, { merge: true });

		return { ok: true, seq: game.seq };
	});
}

/** The holder gives the pen back; from anyone else it changes nothing. */
export function releasePen(
	firestore: Firestore,
	uid: string,
	press: PenPress,
): Promise<ClassNeedsResponse> {
	return changePen(firestore, press, (table) => {
		assertMember(table, press.mainId, uid);

		return table.writerUid === uid ? withoutPen(table) : table;
	});
}

/** The teacher frees a pen whose holder left or fell asleep. */
export function freePen(firestore: Firestore, press: PenPress): Promise<ClassNeedsResponse> {
	return changePen(firestore, press, (table) => (table.writerUid ? withoutPen(table) : table));
}
