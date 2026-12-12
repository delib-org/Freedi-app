import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db } from '../db';
import {
	Collections,
	AgoraSession,
	AgoraSessionStatus,
	functionConfig,
	resolveStagePlan,
} from '@freedi/shared-types';
import { logError } from '../utils/errorHandling';
import { advanceSession } from './stageAdvance';

/**
 * How long past its planned end a lesson must sit before the sweep calls it
 * abandoned. `lessonEndsAt` is only creation + 45 minutes: a teacher who
 * opened the room before the bell, or whose lesson ran long, used to have
 * the whole class thrown to the end mid-discussion at the next top of the
 * hour. The sweep is hygiene for forgotten rooms, never a lesson clock —
 * a room still in use is the teacher's to end.
 */
const ABANDONED_AFTER_MS = 6 * 60 * 60 * 1000;

/**
 * Hourly hygiene: auto-end sessions left open hours after their lesson
 * window, i.e. the teacher forgot to close them (pattern: fn_handleVotingDeadline).
 *
 * Ending goes through the same `advanceSession` the teacher's button uses —
 * straight to the plan's terminal item — so `stageIndex` stays true to
 * `stage`, and the results the screen waits on (class score, agreement, or
 * an opened convergence) are computed by the same code path. A session
 * flipped to `ended` any other way parks every open tab on the "computing"
 * spinner forever.
 */
export const agoraSessionSweep = onSchedule(
	// The shared bundle alone fills the default 256 MiB at startup.
	{ schedule: '0 * * * *', region: functionConfig.region, timeoutSeconds: 540, memory: '512MiB' },
	async () => {
		try {
			const stale = await db
				.collection(Collections.agoraSessions)
				.where('status', 'in', [AgoraSessionStatus.open, AgoraSessionStatus.live])
				.where('lessonEndsAt', '<', Date.now() - ABANDONED_AFTER_MS)
				.get();

			if (stale.empty) return;

			// Sequential on purpose: results can mean an AI call per session, and
			// the sweep rarely has more than a handful to close.
			for (const docSnap of stale.docs) {
				const session = docSnap.data() as AgoraSession;
				try {
					const plan = resolveStagePlan(session);
					const result = await advanceSession(
						session.sessionId,
						{ toIndex: plan.length - 1 },
						{ kind: 'sweep' },
					);
					if (!result.ok && result.reason !== 'stale') {
						logError(new Error(`sweep could not end session: ${result.reason}`), {
							operation: 'agora.sessionSweep.advance',
							metadata: { sessionId: session.sessionId },
						});
					}
				} catch (error) {
					logError(error, {
						operation: 'agora.sessionSweep.results',
						metadata: { sessionId: session.sessionId },
					});
				}
			}

			console.info(`[AgoraSweep] Auto-ended ${stale.size} stale sessions`);
		} catch (error) {
			logError(error, { operation: 'agora.sessionSweep' });
		}
	},
);
