import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassTable,
	NeedsRefusal,
} from '@freedi/shared-types';
import { tableRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { isLive } from '../engine/live';
import { readGame } from '../seats/seatStore';

/**
 * The one pen of a group: who holds it writes the group's proposal, the others read. The first
 * who asks gets it; the holder gives it back, and the teacher can free it.
 */

export interface PenPress {
	mainId: string;
	tableId: string;
	now: number;
}

/** The table after the press, or why not. The same table = nothing to change. */
type PenChange = (table: ClassTable, game: ClassNeedsGame) => ClassTable | NeedsRefusal;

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
		const next = change(table, game);
		if (typeof next === 'string') return { ok: false, reason: next };
		if (next !== table) tx.set(ref, { ...next, updatedAt: now });

		return { ok: true, seq: game.seq };
	});
}

function withoutPen(table: ClassTable): ClassTable {
	const freed = { ...table };
	delete freed.writerUid;

	return freed;
}

function assertMember(table: ClassTable, uid: string): void {
	if (!table.memberUids.includes(uid)) {
		throw new ClassroomError('permission-denied', 'You are not in this group');
	}
}

/** Takes the pen, at the step where groups write. */
export function claimPen(
	firestore: Firestore,
	uid: string,
	press: PenPress,
): Promise<ClassNeedsResponse> {
	return changePen(firestore, press, (table, game) => {
		assertMember(table, uid);
		if (!isLive(game)) return NEEDS_REFUSAL.notLive;
		if (game.plan.steps[game.stepIndex]?.type !== 'groupProposal') return NEEDS_REFUSAL.notNow;
		if (table.writerUid === uid) return table;

		return table.writerUid ? NEEDS_REFUSAL.penTaken : { ...table, writerUid: uid };
	});
}

/** The holder gives the pen back; from anyone else it changes nothing. */
export function releasePen(
	firestore: Firestore,
	uid: string,
	press: PenPress,
): Promise<ClassNeedsResponse> {
	return changePen(firestore, press, (table) => {
		assertMember(table, uid);

		return table.writerUid === uid ? withoutPen(table) : table;
	});
}

/** The teacher frees a pen whose holder left or fell asleep. */
export function freePen(firestore: Firestore, press: PenPress): Promise<ClassNeedsResponse> {
	return changePen(firestore, press, (table) => (table.writerUid ? withoutPen(table) : table));
}
