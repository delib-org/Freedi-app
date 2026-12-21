import { MIX_STATUS, NEEDS_PART, NEEDS_REFUSAL, NEEDS_STATE } from '@freedi/shared-types';
import type { ClassNeed, ClassNeedsGame } from '@freedi/shared-types';
import { changeGame, needsGameRef } from '../engine/gameRef';
import type { GameChange } from '../engine/gameRef';
import { isSameRun } from '../engine/sameRun';
import { countPoints } from '../pick/needChoices';
import { markJoined } from '../rawNeeds/rawNeedStore';
import { needsSourceOf } from '../seams/resolve';
import { needsGroups } from './seating';
import { GAVE_UP } from './stepHandler';
import type { StepContext, StepHandler, WorkOutcome } from './stepHandler';

/**
 * Step 6: the class's needs are made, the teacher looks at them, and each student picks three.
 * Coming here again keeps the needs: only "mix again" makes new ones.
 */

const withoutPoints = ({ points: _points, ...need }: ClassNeed): ClassNeed => need;

const wasOpen = ({ needsState }: ClassNeedsGame): boolean =>
	needsState === NEEDS_STATE.open || needsState === NEEDS_STATE.frozen;

/** The needs are made once; what the class moved away from meanwhile changes nothing. */
async function makeNeeds({ firestore, mainId, game, now }: StepContext): Promise<WorkOutcome> {
	if (game.needsState !== NEEDS_STATE.none) return;
	const built = await needsSourceOf(game).build({ firestore, mainId, game, now });
	const needsVersion = game.needsVersion + 1;
	const current = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame;
	if (!isSameRun(current.work, game.work)) return;
	if (built.ok) await markJoined(firestore, built.joined, needsVersion);
	const change: GameChange = built.ok
		? {
				needs: built.needs,
				needsState: NEEDS_STATE.proposed,
				needsVersion,
				mix: { ...built.mix, status: MIX_STATUS.done },
			}
		: { mix: { ...built.mix, status: MIX_STATUS.failed } };
	await changeGame(firestore, mainId, now, (latest) =>
		isSameRun(latest.work, game.work) ? { change } : { refusal: 'moved' },
	);

	return built.ok ? undefined : GAVE_UP;
}

export const needsPick: StepHandler = {
	refusal: needsGroups,

	/** What was open once is open again at once: a need that changes now would change what they chose. */
	landsOn: (game) => (wasOpen(game) ? NEEDS_PART.pick : null),

	/** The rules let a phone write its choice only while the needs are open. */
	opens: ({ needs }, partKey) =>
		partKey === NEEDS_PART.pick
			? { needsState: NEEDS_STATE.open, needs: needs.map(withoutPoints) }
			: {},

	work: makeNeeds,
	close: countPoints,
};

/** From step 7 on: a game with no needs has nothing to answer. */
export const needsClassNeeds: NonNullable<StepHandler['refusal']> = async (ctx) =>
	(await needsGroups(ctx)) ?? (ctx.game.needs.length > 0 ? null : NEEDS_REFUSAL.noClassNeeds);

/** The picks are over: no phone writes one, so the points stand. */
export const freezesNeeds: StepHandler['opens'] = () => ({ needsState: NEEDS_STATE.frozen });
