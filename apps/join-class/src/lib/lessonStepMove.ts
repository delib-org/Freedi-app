import type { LessonStatus, LessonStepKey } from '@freedi/shared-types';
import { classEnterTableTalk } from './classroom/api';
import { lockSidesAfterMove } from './classroom/sideLock';
import { planStepMove, stepFollowMePath } from './lessonCore';
import { captureException } from './sentry';
import { setMainStatementSetting, setPowerFollowMe } from './store';

/**
 * The one way a game moves to a step, whoever asks: the console's rail and a list row's
 * "start again". Writes the step (an `open` game turns live with it), sends every device to the
 * step's screen, empties the tables on entering table talk, and locks the sides on reaching
 * Vote / Summary. The caller decides whether the move is allowed.
 */

export interface StepMove {
	mainId: string;
	/** The step to move to: an index into `steps`. */
	index: number;
	/** The game's status as it is stored now. */
	status: LessonStatus;
	/** The game's own list of steps (an old game keeps its shorter list). */
	steps: readonly LessonStepKey[];
	/** The step the game is at before the move. */
	previousKey: LessonStepKey;
}

export async function moveToStep(move: StepMove): Promise<void> {
	const { mainId, index, status, steps, previousKey } = move;
	const key = steps[index];
	await setMainStatementSetting(mainId, {
		statementSettings: { lessonPlan: planStepMove(index, status, Date.now(), steps) },
	});
	await setPowerFollowMe(mainId, stepFollowMePath(mainId, key));
	// A re-click on the step the game is already at must not reset the tables.
	if (key === 'tableTalk' && previousKey !== 'tableTalk') await resetTablesForTalk(mainId);
	await lockSidesAfterMove(mainId, key);
}

/** Entering table talk gives every table a fresh round. Never throws: the step has moved already. */
async function resetTablesForTalk(mainId: string): Promise<void> {
	try {
		await classEnterTableTalk({ mainId });
	} catch (err) {
		captureException(err, { operation: 'lesson.resetTablesForTalk', mainId });
	}
}
