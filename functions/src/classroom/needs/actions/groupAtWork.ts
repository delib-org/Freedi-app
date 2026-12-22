import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable, NeedsRefusal } from '@freedi/shared-types';
import { tableRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { needsGameRef } from '../engine/gameRef';
import { isLive } from '../engine/live';

/** Who asks for a group's proposal, and when. */
export interface GroupPress {
	mainId: string;
	tableId: string;
	uid: string;
	now: () => number;
}

/** Why no group writes now, or null at the step where they do. */
export function whyNotWriting(game: ClassNeedsGame): NeedsRefusal | null {
	if (!isLive(game)) return NEEDS_REFUSAL.notLive;

	return game.plan.steps[game.stepIndex]?.type === 'groupProposal' ? null : NEEDS_REFUSAL.notNow;
}

export function assertMember(
	table: ClassTable | undefined,
	mainId: string,
	uid: string,
): asserts table is ClassTable {
	if (!table || table.mainId !== mainId) {
		throw new ClassroomError('not-found', 'This group does not exist');
	}
	if (!table.memberUids.includes(uid)) {
		throw new ClassroomError('permission-denied', 'You are not in this group');
	}
}

/** The game, for a member of the group. Throws for anyone else. */
export async function gameOfMember(
	firestore: Firestore,
	{ mainId, tableId, uid }: GroupPress,
): Promise<ClassNeedsGame> {
	const [gameSnap, tableSnap] = await Promise.all([
		needsGameRef(firestore, mainId).get(),
		tableRef(firestore, tableId).get(),
	]);
	const game = gameSnap.data() as ClassNeedsGame | undefined;
	if (!game) throw new ClassroomError('not-found', 'Game not found');
	assertMember(tableSnap.data() as ClassTable | undefined, mainId, uid);

	return game;
}
