import { onSchedule } from 'firebase-functions/v2/scheduler';
import type { Firestore, Query } from 'firebase-admin/firestore';
import {
	CLASS_NEEDS_GAMES_COLLECTION,
	CLOCK_STATE,
	NEEDS_GAME_STATUS,
	SWEEP_GRACE_MS,
	WORK_STATUS,
	functionConfig,
} from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { db } from '../../db';
import { logError } from '../../utils/errorHandling';
import { advanceIfDue } from './engine/advance';
import { failWork, runOwedWork } from './engine/work';

/**
 * `classNeedsSweep`: the guarantee behind the nudges (architecture 3.2). Every minute it
 * moves the games whose time is over although no device asked, and runs again the work of
 * a server that died in the middle.
 */

/** Longer than a callable may run, so work this old has no server any more. */
export const WORK_STALE_MS = 90_000;
const SWEEP_LIMIT = 50;

export interface SweepResult {
	moved: number;
	resumed: number;
}

async function gamesOf(query: Query): Promise<ClassNeedsGame[]> {
	return (await query.limit(SWEEP_LIMIT).get()).docs.map((d) => d.data() as ClassNeedsGame);
}

async function moveOverdue(
	firestore: Firestore,
	game: ClassNeedsGame,
	now: number,
): Promise<boolean> {
	const result = await advanceIfDue(firestore, game.mainId, game.seq, now);
	if (result.moved) await runOwedWork(firestore, result.game);

	return result.moved;
}

async function resumeWork(
	firestore: Firestore,
	game: ClassNeedsGame,
	now: number,
): Promise<boolean> {
	const next = game.work ? await failWork(firestore, game.mainId, game.work, now) : null;
	if (next) await runOwedWork(firestore, next);

	return next !== null;
}

/** One game that fails never stops the others. */
async function countDone(
	games: readonly ClassNeedsGame[],
	operation: string,
	act: (game: ClassNeedsGame) => Promise<boolean>,
): Promise<number> {
	const done = await Promise.all(
		games.map(async (game) => {
			try {
				return await act(game);
			} catch (error) {
				logError(error, { operation, statementId: game.mainId });

				return false;
			}
		}),
	);

	return done.filter(Boolean).length;
}

export async function sweepNeedsGames(firestore: Firestore, now: number): Promise<SweepResult> {
	const games = firestore.collection(CLASS_NEEDS_GAMES_COLLECTION);
	const [overdue, stale] = await Promise.all([
		gamesOf(
			games
				.where('status', '==', NEEDS_GAME_STATUS.live)
				.where('clock.state', '==', CLOCK_STATE.running)
				.where('clock.endsAt', '<=', now - SWEEP_GRACE_MS),
		),
		gamesOf(
			games
				.where('status', '==', NEEDS_GAME_STATUS.live)
				.where('work.status', '==', WORK_STATUS.running)
				.where('work.startedAt', '<=', now - WORK_STALE_MS),
		),
	]);
	const [moved, resumed] = await Promise.all([
		countDone(overdue, 'classroom.needs.sweep.move', (game) => moveOverdue(firestore, game, now)),
		countDone(stale, 'classroom.needs.sweep.work', (game) => resumeWork(firestore, game, now)),
	]);

	return { moved, resumed };
}

export const classNeedsSweep = onSchedule(
	{ schedule: 'every 1 minutes', region: functionConfig.region, timeoutSeconds: 60 },
	async () => {
		try {
			await sweepNeedsGames(db, Date.now());
		} catch (error) {
			logError(error, { operation: 'classroom.classNeedsSweep' });
		}
	},
);
