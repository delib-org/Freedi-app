import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type {
	ClassNeed,
	ClassNeedsGame,
	Coverage,
	GameMix,
	GameRules,
	ProposalBody,
	StatementSubscription,
} from '@freedi/shared-types';
import type { GetAll } from '../../classSides';
import type { StepContext } from '../steps/stepHandler';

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
	/** The needs that matter most to them, when the class already has its needs. */
	ranked?: unknown;
}

/** What the source made, and what the stage may tell about it. */
export type BuiltNeeds = { mix: Omit<GameMix, 'status'> } & (
	| {
			ok: true;
			needs: ClassNeed[];
			/** Every student sentence that was read: the need it joined, or null. */
			joined: Map<string, string | null>;
	  }
	| { ok: false }
);

/** Where the class's needs come from. */
export interface NeedsSourceSeam {
	/** Each student writes a sentence at the needs step. */
	takesRawNeeds: boolean;
	/** The teacher may change a need before the class picks. */
	teacherMayEdit: boolean;
	/** The needs of the class. Changes no game doc: the step decides what becomes of them. */
	build(ctx: StepContext): Promise<BuiltNeeds>;
}

export type ProposalParse =
	| { ok: true; body: ProposalBody }
	| { ok: false; problem: 'empty' | 'too-long' };

/** What a group writes. */
export interface ProposalFormSeam {
	/** The most characters a refused proposal may bring to the teacher's flag. */
	maxChars: number;
	/** Checks and limits what a phone sent; its shape is never trusted. */
	parse(raw: unknown, rules: GameRules): ProposalParse;
	/** The same for two bodies that say the same. */
	hashOf(body: ProposalBody): string;
	/** The words a language check must read. */
	textToModerate(body: ProposalBody): string;
}

/** How a proposal is held against the class's needs. */
export interface ProposalCheckSeam {
	/** Which needs it answers, or null when no answer came. */
	check(
		ctx: { firestore: Firestore; game: ClassNeedsGame; now: number },
		body: ProposalBody,
	): Promise<Coverage | null>;
}
