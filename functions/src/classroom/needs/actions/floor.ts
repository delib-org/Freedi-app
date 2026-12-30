import type { Firestore } from 'firebase-admin/firestore';
import {
	NEEDS_REFUSAL,
	endTurn as endTurnRule,
	skipTurn as skipTurnRule,
	takeFloor as takeFloorRule,
} from '@freedi/shared-types';
import type { ClassNeedsResponse, ClassTable } from '@freedi/shared-types';
import { tableRef } from '../../classroomAccess';
import { readGame } from '../seats/seatStore';
import { assertMember } from './groupAtWork';

/**
 * 'ownPace' games: the presses on a group's floor. The rules are pure, in shared `pace.ts`
 * (`takeFloor`, `endTurn`, `skipTurn`); each handler reads, asks them and writes in one transaction,
 * so of two students who press together one gets the floor.
 */

export interface FloorPress {
	mainId: string;
	tableId: string;
	uid: string;
	/** The part of the step the group is at on the phone that pressed. */
	partIndex: number;
	now: number;
}

type FloorHandler = (firestore: Firestore, press: FloorPress) => Promise<ClassNeedsResponse>;

function onFloor(rule: typeof takeFloorRule): FloorHandler {
	return (firestore, { mainId, tableId, uid, partIndex, now }) => {
		const ref = tableRef(firestore, tableId);

		return firestore.runTransaction(async (tx): Promise<ClassNeedsResponse> => {
			const [game, snap] = await Promise.all([readGame(tx, firestore, mainId), tx.get(ref)]);
			const table = snap.data() as ClassTable | undefined;
			assertMember(table, mainId, uid);
			// An older game gives the turns by the clock: there is nothing to press.
			if (!game.plan.rules.ownPace) return { ok: false, reason: NEEDS_REFUSAL.notNow };
			const change = rule(game, table, { uid, partIndex, now });
			if (!change.ok) return { ok: false, reason: change.reason };
			if (change.pace) tx.update(ref, { pace: change.pace, updatedAt: now });

			return { ok: true, seq: game.seq };
		});
	};
}

export const takeFloor: FloorHandler = onFloor(takeFloorRule);
export const endTurn: FloorHandler = onFloor(endTurnRule);
export const skipTurn: FloorHandler = onFloor(skipTurnRule);
