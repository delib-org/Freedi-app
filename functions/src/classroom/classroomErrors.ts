import { HttpsError, FunctionsErrorCode } from 'firebase-functions/v2/https';
import type { ClassRegistrationErrorReason } from '@freedi/shared-types';
import { logError } from '../utils/errorHandling';

/** Refusals the client treats specially instead of showing a generic error. */
export type ClassroomErrorReason =
	| 'already-asked'
	| 'already-passed'
	| 'turn-claimed'
	| 'talk-not-over'
	| 'all-asked'
	| 'not-speaker'
	| 'minute-over'
	| 'no-question'
	| 'question-used'
	| 'floor-taken'
	| 'already-answered'
	| 'others-first'
	| 'lesson-ended'
	| 'not-table-talk'
	| 'no-ballot'
	| 'vote-running'
	| 'vote-closed'
	| 'last-candidate'
	| 'reply-too-long'
	| 'proposal-too-long'
	| 'already-proposed'
	| 'proposal-id-taken'
	| 'not-no-device'
	/** classSaveName: another student of this lesson has the name. */
	| 'name-taken'
	/** classSaveName: the student has a name and nobody asked for a new one. */
	| 'name-already-set'
	/** Needs game: the name or the seat cannot change now (lesson paused or ended). */
	| 'not-live'
	/** Needs game: a mix or a deal runs; the client tries again. */
	| 'not-now'
	/** Needs game: nobody in the game to move from or to. */
	| 'no-match'
	| 'vote-paused'
	/** The vote's proposals cannot change once a vote is cast. */
	| 'votes-cast'
	| 'not-a-candidate'
	| 'own-questions-off'
	| 'turns-done'
	| 'not-talking'
	| 'already-moved'
	/** A running, paused or open lesson cannot be removed from the teacher's lists. */
	| 'lesson-running'
	/** A needs game whose plan still lacks something it cannot start without. */
	| 'plan-not-ready'
	/** Permanent delete (classDeleteRemoved): the item is not on the removed list yet. */
	| 'not-removed'
	/** Permanent delete: a plan or game that still has lessons. */
	| 'has-lessons'
	/** Permanent delete: an old lesson (no plan link) cannot be deleted for good. */
	| 'not-deletable'
	/** Forced delete of a plan: another teacher made a lesson from it. */
	| 'others-lessons'
	/** A lesson (or plan, game) whose permanent delete has begun cannot be restored or started. */
	| 'being-deleted'
	/** Proposals pen: someone else took it first / the table is not writing / not the pen holder / already sent. */
	| 'pen-taken'
	| 'not-writing'
	| 'no-pen'
	| 'already-written'
	/** The lesson's tables come from its registration (classCopySeating), not from a deal. */
	| 'registration-connected'
	/** classPlanCover: the day's pictures for this plan are used up / the question cannot be illustrated / no image key. */
	| 'cover-limit'
	| 'cover-refused'
	| 'not-configured'
	| ClassRegistrationErrorReason;

/**
 * A refusal the engine's pure logic raises. It carries the callable error code
 * so the pure modules stay free of the firebase-functions runtime (testable in
 * plain Jest) while the callables still answer with a precise HttpsError.
 */
export class ClassroomError extends Error {
	readonly code: FunctionsErrorCode;
	/** Machine-readable cause the client can branch on (e.g. 'turn-claimed'). */
	readonly reason?: ClassroomErrorReason;

	constructor(code: FunctionsErrorCode, message: string, reason?: ClassroomErrorReason) {
		super(message);
		this.name = 'ClassroomError';
		this.code = code;
		this.reason = reason;
	}
}

interface FailureContext {
	operation: string;
	userId?: string;
	statementId?: string;
	metadata?: Record<string, unknown>;
}

/**
 * Turn whatever a callable body threw into the HttpsError the client sees.
 * Deliberate refusals pass through with their code; anything else is logged
 * with context and answered with a bare `internal` (no stack, no internals).
 */
export function toHttpsError(error: unknown, context: FailureContext): HttpsError {
	if (error instanceof HttpsError) return error;
	if (error instanceof ClassroomError) {
		return error.reason
			? new HttpsError(error.code, error.message, { reason: error.reason })
			: new HttpsError(error.code, error.message);
	}
	logError(error, context);

	return new HttpsError('internal', 'The classroom request failed');
}
