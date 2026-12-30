import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { CLASS_TABLES_COLLECTION, Collections, Role, opensGroups } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable, StatementSubscription } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { tableRef } from '../../classroomAccess';
import { isNamedStudent } from '../../studentName';
import { needsGameRef } from '../engine/gameRef';
import { coded } from './groupCodes';
import { groupsOf } from './seatPlan';

/**
 * Reads and writes the seats of a needs game in one transaction: the tables, and the copy of
 * the groups on the game doc. The game doc changes elsewhere through `changeGame`; here it goes
 * with the tables, or two students seated at once would leave it with a stale list.
 */

export interface Seats {
	game: ClassNeedsGame;
	tables: ClassTable[];
}

export async function readGame(
	tx: Transaction,
	firestore: Firestore,
	mainId: string,
): Promise<ClassNeedsGame> {
	const game = (await tx.get(needsGameRef(firestore, mainId))).data() as ClassNeedsGame | undefined;
	if (!game) throw new ClassroomError('not-found', 'Game not found');

	return game;
}

export async function readSeats(
	tx: Transaction,
	firestore: Firestore,
	mainId: string,
): Promise<Seats> {
	const [game, tables] = await Promise.all([
		readGame(tx, firestore, mainId),
		tx.get(firestore.collection(CLASS_TABLES_COLLECTION).where('mainId', '==', mainId)),
	]);

	return {
		game,
		tables: tables.docs.map((doc) => doc.data() as ClassTable).sort((a, b) => a.n - b.n),
	};
}

/** The groups as they sit now, outside a transaction. */
export async function tablesOf(firestore: Firestore, mainId: string): Promise<ClassTable[]> {
	const { docs } = await firestore
		.collection(CLASS_TABLES_COLLECTION)
		.where('mainId', '==', mainId)
		.get();

	return docs.map((doc) => doc.data() as ClassTable);
}

/**
 * The class's students: member subscriptions with a name, whose seat did not move away. Nobody
 * without a name is seated or counted.
 */
export async function readStudents(
	tx: Transaction,
	firestore: Firestore,
	mainId: string,
): Promise<StatementSubscription[]> {
	const snap = await tx.get(
		firestore
			.collection(Collections.statementsSubscribe)
			.where('statementId', '==', mainId)
			.where('role', '==', Role.member),
	);

	return snap.docs
		.map((doc) => doc.data() as StatementSubscription)
		.filter(
			(sub) => typeof sub.userId === 'string' && sub.userId.length > 0 && isNamedStudent(sub),
		);
}

/**
 * Writes the tables that changed, removes those that are gone, and the groups with them. In a
 * game where students open the groups, this is also where each group gets its code.
 */
export function writeSeats(
	tx: Transaction,
	firestore: Firestore,
	before: Seats,
	seated: readonly ClassTable[],
	now: number,
): void {
	const tables = opensGroups(before.game.plan) ? coded(seated) : seated;
	const kept = new Set(tables.map((table) => table.tableId));
	for (const table of tables) {
		if (!before.tables.includes(table)) tx.set(tableRef(firestore, table.tableId), table);
	}
	for (const { tableId } of before.tables) {
		if (!kept.has(tableId)) tx.delete(tableRef(firestore, tableId));
	}
	tx.update(needsGameRef(firestore, before.game.mainId), {
		groups: groupsOf(tables),
		updatedAt: now,
	});
}
