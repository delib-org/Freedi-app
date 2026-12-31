import { NEEDS_PART, remaining } from '@freedi/shared-types';
import type {
	ClassAwayMark,
	ClassNeedsGame,
	ClassNeedsRatingStage,
	ClassTable,
} from '@freedi/shared-types';
import { partAt, stepAt } from './gameState';

/** Pure: who left the game, and whom the teacher may want to walk over to (IA needs-after-doron G). Nothing is written. */

export const AWAY_AFTER_MS = 20_000;
const MS_PER_SECOND = 1_000;

export type ApproachReason = 'away' | 'idle';

export interface ApproachStudent {
	uid: string;
	name: string;
	/** The student chose a side. */
	chosen: boolean;
}

export interface ApproachInput {
	game: ClassNeedsGame;
	now: number;
	students: readonly ApproachStudent[];
	marks: readonly ClassAwayMark[];
	/** Who sent a need; null until read. */
	wroteUids: readonly string[] | null;
	pickingUids: readonly string[] | null;
	rating: ClassNeedsRatingStage | null;
	tables: readonly ClassTable[];
}

export interface ApproachRow {
	uid: string;
	name: string;
	reason: ApproachReason;
}

/** "Not started" is said only after half of a part that has a length. */
function isHalfOver(game: ClassNeedsGame, now: number): boolean {
	const seconds = partAt(game)?.seconds ?? 0;

	return seconds > 0 && remaining(game.clock, now) <= (seconds * MS_PER_SECOND) / 2;
}

const notIn = (done: readonly string[] | null | undefined) => {
	const set = done ? new Set(done) : null;

	return (uid: string): boolean => set !== null && !set.has(uid);
};

/** Who has not started the part the class is at; nobody at a step with nothing to do alone. */
function idleTest(input: ApproachInput): (student: ApproachStudent) => boolean {
	const { game, wroteUids, pickingUids, rating, tables } = input;
	const nobody = (): boolean => false;
	if (!isHalfOver(game, input.now)) return nobody;
	const step = stepAt(game)?.type;
	const part = partAt(game)?.key;
	if (step === 'side') return ({ chosen }) => !chosen;
	if (step === 'needsInput' && part === NEEDS_PART.write) {
		const is = notIn(wroteUids);

		return ({ uid }) => is(uid);
	}
	if (part === NEEDS_PART.pick) {
		const is = notIn(pickingUids);

		return ({ uid }) => is(uid);
	}
	if (part === NEEDS_PART.rate || part === NEEDS_PART.rateAgain) {
		const expected = new Set(rating?.studentUids ?? []);
		const is = notIn(rating ? (rating.startedUids ?? null) : null);

		return ({ uid }) => expected.has(uid) && is(uid);
	}
	if (step === 'groupProposal' && part === NEEDS_PART.write) {
		const silent = new Set(
			tables.filter(({ tableId }) => !game.sent?.[tableId]).flatMap((table) => table.memberUids),
		);

		return ({ uid }) => silent.has(uid);
	}

	return nobody;
}

/** Phones that left the game long enough ago to say so. */
export function awayUids(marks: readonly ClassAwayMark[], now: number): Set<string> {
	return new Set(
		marks
			.filter(({ awayAt }) => awayAt !== undefined && now - awayAt >= AWAY_AFTER_MS)
			.map(({ uid }) => uid),
	);
}

export function approachRows(input: ApproachInput): ApproachRow[] {
	const away = awayUids(input.marks, input.now);
	const isIdle = idleTest(input);

	return input.students.flatMap((student): ApproachRow[] => {
		const { uid, name } = student;
		if (away.has(uid)) return [{ uid, name, reason: 'away' }];

		return isIdle(student) ? [{ uid, name, reason: 'idle' }] : [];
	});
}
