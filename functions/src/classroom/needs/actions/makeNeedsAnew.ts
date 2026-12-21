import type { Firestore } from 'firebase-admin/firestore';
import {
	MIX_STATUS,
	NEEDS_PART,
	NEEDS_REFUSAL,
	NEEDS_STATE,
	WORK_STATUS,
	classNeedId,
} from '@freedi/shared-types';
import type { ClassNeed, ClassNeedsGame, GamePlan, PlanPosition } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { partAt } from '../engine/partAt';
import { advanced, movedTo } from '../engine/position';
import { ALREADY, move } from '../engine/teacherMoves';
import type { MoveResult } from '../engine/teacherMoves';
import { needTextOf } from '../rawNeeds/needText';
import { markJoined, readRawNeeds } from '../rawNeeds/rawNeedStore';

/** The three ways the teacher gets needs again: another mix, her own pick, or more writing. */

const isAtPick = (game: ClassNeedsGame): boolean => partAt(game).step.type === 'needsPick';

/** The mix gave up, and the class stands until she decides. */
const mixFailed = (game: ClassNeedsGame): boolean =>
	partAt(game).part.key === NEEDS_PART.mixing && game.work?.status === WORK_STATUS.failed;

function positionOf(plan: GamePlan, type: string, partKey: string): PlanPosition {
	const stepIndex = plan.steps.findIndex((step) => step.type === type);
	const partIndex = plan.steps[stepIndex]?.parts.findIndex(({ key }) => key === partKey) ?? -1;
	if (partIndex < 0) throw new RangeError(`The plan has no ${type}.${partKey}`);

	return { stepIndex, partIndex };
}

/**
 * New needs in place of these. What was picked, checked or compared against the old ones stops
 * counting by its version; proposals keep their text.
 */
export function mixAgain(firestore: Firestore, mainId: string, now: number): Promise<MoveResult> {
	return move(firestore, mainId, now, (game) => {
		if (!isAtPick(game)) return { refusal: NEEDS_REFUSAL.notNow };
		if (game.work?.status === WORK_STATUS.running) return { refusal: ALREADY };
		const mixing = positionOf(game.plan, 'needsPick', NEEDS_PART.mixing);

		return {
			change: {
				...movedTo(game, mixing, now),
				needs: [],
				needsState: NEEDS_STATE.none,
				mix: undefined,
			},
		};
	});
}

/** Writing again, with its full time. What was sent stays, and may be sent anew. */
export function writeMore(firestore: Firestore, mainId: string, now: number): Promise<MoveResult> {
	return move(firestore, mainId, now, (game) =>
		mixFailed(game)
			? { change: movedTo(game, positionOf(game.plan, 'needsInput', NEEDS_PART.write), now) }
			: { refusal: NEEDS_REFUSAL.notNow },
	);
}

/** She ticks sentences, and they are the class's needs as they were written. */
export async function pickNeedsByHand(
	firestore: Firestore,
	mainId: string,
	rawNeedIds: unknown,
	now: number,
): Promise<MoveResult> {
	const ids = Array.isArray(rawNeedIds) ? [...new Set<unknown>(rawNeedIds)] : [];
	const raw = await readRawNeeds(firestore, mainId);
	const picked = raw.filter(({ id }) => ids.includes(id));
	if (picked.length === 0 || picked.length < ids.length) {
		throw new ClassroomError('invalid-argument', 'Pick sentences of this class');
	}
	const needs = picked.map(
		({ need }, index): ClassNeed => ({
			needId: classNeedId(index + 1),
			text: needTextOf(need.text),
			sourceCount: 1,
			...(need.uncheckedAt ? { uncheckedAt: now } : {}),
		}),
	);
	const result = await move(firestore, mainId, now, (game) => {
		if (!mixFailed(game)) return { refusal: NEEDS_REFUSAL.notNow };
		if (needs.length > game.plan.rules.needsCount) return { refusal: NEEDS_REFUSAL.needsFull };

		return {
			change: {
				...advanced(game, now),
				needs,
				needsState: NEEDS_STATE.proposed,
				needsVersion: game.needsVersion + 1,
				mix: { status: MIX_STATUS.manual, rawCount: raw.length, attempt: 0 },
			},
		};
	});
	if (result.ok) {
		const joined = new Map<string, string | null>(raw.map(({ id }) => [id, null]));
		picked.forEach(({ id }, index) => joined.set(id, needs[index].needId));
		await markJoined(firestore, joined, result.game.needsVersion);
	}

	return result;
}
