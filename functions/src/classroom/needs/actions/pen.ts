import type { Firestore, Transaction } from 'firebase-admin/firestore';
import {
	EARLY_MS,
	NEEDS_PEN_IDLE_MS,
	NEEDS_REFUSAL,
	nextWriter,
	opensGroups,
	penLeftMs,
	penTimeOf,
	remaining,
} from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassTable,
} from '@freedi/shared-types';
import { tableRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { needsGameRef } from '../engine/gameRef';
import { proposalRef } from '../proposals/proposalStore';
import { readGame } from '../seats/seatStore';
import { assertMember, whyNotWriting } from './groupAtWork';

/**
 * The one pen of a group: who holds it writes the group's proposal, the others read. The first
 * who asks gets it; the holder gives it back, the teacher can free it, and a member may take it
 * from a holder who stopped. After the time the teacher set it moves to the next member.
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
	delete freed.writerFromMs;
	delete freed.writerVisit;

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

/** Puts the pen in a member's hand. The proposal's doc names them, so nobody reads them as idle. */
function givePenTo(
	tx: Transaction,
	firestore: Firestore,
	{ game, table, uid, now }: { game: ClassNeedsGame; table: ClassTable; uid: string; now: number },
): void {
	const { mainId, tableId } = table;
	tx.set(tableRef(firestore, tableId), {
		...table,
		writerUid: uid,
		writerFromMs: penTimeOf(game, now),
		...(game.plan.rules.ownPace ? { writerVisit: game.stepEnteredAt ?? 0 } : {}),
		updatedAt: now,
	});
	tx.set(
		proposalRef(firestore, tableId),
		{ mainId, tableId, draftAt: now, draftBy: uid },
		{ merge: true },
	);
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
		givePenTo(tx, firestore, { game, table, uid, now });
		// Phones cannot read the other groups' pens, so the game tells them the groups are closed.
		if (opensGroups(game.plan) && !game.groupsWrote) {
			tx.update(needsGameRef(firestore, mainId), { groupsWrote: true, updatedAt: now });
		}

		return { ok: true, seq: game.seq };
	});
}

/**
 * The holder's time is over: the pen moves to the next member. Every phone of the group may ask;
 * the first moves it, and for the others there is nothing left to do.
 */
export function passPen(
	firestore: Firestore,
	uid: string,
	{ mainId, tableId, now }: PenPress,
): Promise<ClassNeedsResponse> {
	return firestore.runTransaction(async (tx): Promise<ClassNeedsResponse> => {
		const [game, tableSnap] = await Promise.all([
			readGame(tx, firestore, mainId),
			tx.get(tableRef(firestore, tableId)),
		]);
		const table = tableSnap.data() as ClassTable | undefined;
		assertMember(table, mainId, uid);
		const refusal = whyNotWriting(game);
		if (refusal) return { ok: false, reason: refusal };
		const left = penLeftMs(table, game, now);
		const next = nextWriter(table);
		if (left !== null && left <= EARLY_MS && remaining(game.clock, now) > 0 && next) {
			givePenTo(tx, firestore, { game, table, uid: next, now });
		}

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
