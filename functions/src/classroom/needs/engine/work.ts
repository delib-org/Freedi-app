import type { Firestore } from 'firebase-admin/firestore';
import { PART_UNTIL, WORK_STATUS } from '@freedi/shared-types';
import type { ClassNeedsGame, GameWork } from '@freedi/shared-types';
import { logError } from '../../../utils/errorHandling';
import { handlerOf } from '../steps';
import type { HandlerOf } from '../steps';
import { GAVE_UP } from '../steps/stepHandler';
import type { WorkOutcome } from '../steps/stepHandler';
import { changeGame } from './gameRef';
import { partAt } from './partAt';
import { advanced } from './position';
import { isSameRun } from './sameRun';

/**
 * Server work owed at a position: closing the step the class left, then what the entered
 * part needs. The game doc says what is owed, so work whose server died is found and run
 * again by the sweep. An untimed part ends when its work does.
 */

/** One run and one more after a failure or a death; then the teacher decides. */
export const WORK_MAX_ATTEMPTS = 2;

export interface WorkDeps {
	now: () => number;
	handlers: HandlerOf;
}
const DEFAULT_DEPS: WorkDeps = { now: Date.now, handlers: handlerOf };

const isOwed = (game: ClassNeedsGame): boolean => game.work?.status === WORK_STATUS.running;

async function runOnce(
	firestore: Firestore,
	game: ClassNeedsGame,
	work: GameWork,
	{ now, handlers }: WorkDeps,
): Promise<WorkOutcome> {
	const ctx = { firestore, mainId: game.mainId, game, now: now() };
	const { step, part } = partAt(game);
	for (const stepIndex of work.closesSteps ?? []) {
		await handlers(game.plan.steps[stepIndex]).close?.(ctx);
	}

	return handlers(step).work?.(ctx, part.key);
}

/** Marks the run done; an untimed part then hands over to the next one. Null when the class moved on. */
async function finish(
	firestore: Firestore,
	mainId: string,
	run: GameWork,
	{ now, handlers }: WorkDeps,
): Promise<ClassNeedsGame | null> {
	const at = now();
	const result = await changeGame(firestore, mainId, at, (game) => {
		if (!isSameRun(game.work, run)) return { refusal: 'moved' };
		const done: GameWork = { ...run, status: WORK_STATUS.done };
		const { part } = partAt(game);
		if (part.until === PART_UNTIL.work && part.seconds === 0) {
			return { change: advanced({ ...game, work: done }, at, handlers) };
		}

		return { change: { work: done } };
	});

	return result.changed ? result.game : null;
}

/** Counts the failed run: another attempt while one is left, else `failed`. Null when the class moved on. */
export async function failWork(
	firestore: Firestore,
	mainId: string,
	run: GameWork,
	now: number,
	maxAttempts: number = WORK_MAX_ATTEMPTS,
): Promise<ClassNeedsGame | null> {
	const result = await changeGame(firestore, mainId, now, (game) => {
		if (!isSameRun(game.work, run)) return { refusal: 'moved' };
		const work: GameWork =
			run.attempt < maxAttempts
				? { ...run, attempt: run.attempt + 1, startedAt: now }
				: { ...run, status: WORK_STATUS.failed };

		return { change: { work } };
	});

	return result.changed ? result.game : null;
}

/** Runs everything the game owes, through every untimed part that follows. */
export async function runOwedWork(
	firestore: Firestore,
	start: ClassNeedsGame,
	given: Partial<WorkDeps> = {},
): Promise<void> {
	const deps: WorkDeps = { ...DEFAULT_DEPS, ...given };
	let game: ClassNeedsGame | null = start;
	while (game?.work && isOwed(game)) {
		const run: GameWork = game.work;
		const { mainId } = game;
		try {
			if ((await runOnce(firestore, game, run, deps)) === GAVE_UP) {
				await failWork(firestore, mainId, run, deps.now(), run.attempt);

				return;
			}
		} catch (error) {
			logError(error, {
				operation: 'classroom.needs.work',
				statementId: mainId,
				metadata: { key: run.key, attempt: run.attempt, closesSteps: run.closesSteps },
			});
			game = await failWork(firestore, mainId, run, deps.now());
			continue;
		}
		game = await finish(firestore, mainId, run, deps);
	}
}
