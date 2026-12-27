import {
	CLASS_GAME_KIND,
	NEEDS_GAME_STATUS,
	NEEDS_STATE,
	buildPlan,
	guidingQuestionsOf,
	idleClock,
	questionRoundsOf,
} from '@freedi/shared-types';
import type { ClassGameSnapshot, ClassNeedsGame } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';

/**
 * The game doc a new lesson starts with, or null for today's game. A kind this server
 * does not know is refused: a lesson without its game would leave the class on a blank screen.
 */
export function newGame(
	mainId: string,
	snapshot: ClassGameSnapshot,
	now: number,
): ClassNeedsGame | null {
	const kind = snapshot.settings.classGameKind;
	if (!kind) return null;
	const plan = buildPlan(snapshot);
	if (!plan)
		throw new ClassroomError('failed-precondition', 'This kind of game cannot be played yet');

	return {
		mainId,
		kind: CLASS_GAME_KIND.needs,
		plan,
		question: snapshot.questions.find((q) => q.classRole === 'challenge')?.text ?? '',
		...(questionRoundsOf(snapshot.settings) > 0
			? {
					guiding: {
						questions: guidingQuestionsOf(snapshot),
						allowOwn: snapshot.settings.allowOwnQuestions !== false,
						visit: 0,
					},
				}
			: {}),
		stepIndex: 0,
		partIndex: 0,
		seq: 0,
		clock: idleClock(),
		status: NEEDS_GAME_STATUS.live,
		groups: [],
		needs: [],
		needsState: NEEDS_STATE.none,
		needsVersion: 0,
		startedAt: now,
		updatedAt: now,
	};
}
