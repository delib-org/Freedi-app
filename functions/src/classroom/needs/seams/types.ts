import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { StatementSubscription } from '@freedi/shared-types';
import type { GetAll } from '../../classSides';

/**
 * The seams of a needs game (architecture 1.3): where one kind of game differs from another.
 * Each interface comes with its first implementation, named by `game.plan.seams`.
 */

export interface MixBucket {
	bucket: string;
	/** 0..100, orders the students of one bucket: the most convinced are spread first. */
	strength?: number;
}

/** What the groups are mixed by. Buckets stay on the server: none is ever written where a client reads. */
export interface MixKeySeam {
	/** Deal order: opposing ends first, the middle last. A student with no key counts as the last. */
	bucketOrder: readonly string[];
	bucketsOf(
		firestore: Firestore,
		mainId: string,
		students: readonly StatementSubscription[],
		getAll: GetAll,
	): Promise<Map<string, MixBucket>>;
	/** A latecomer's answer, checked. Null when they gave none; throws on a value that is not an answer. */
	readLate(input: LateInput): MixBucket | null;
	/** Keeps a latecomer's answer. The rules would refuse the phone once the class is seated. */
	storeLate(
		tx: Transaction,
		firestore: Firestore,
		who: { mainId: string; uid: string; now: number },
		answer: MixBucket,
	): void;
	/** The class is seated: from here the key changes nobody's place. */
	afterSeating(firestore: Firestore, mainId: string, now: number): Promise<void>;
}

/** What a latecomer's phone sends, whatever the kind of game asks. */
export interface LateInput {
	side?: unknown;
}
