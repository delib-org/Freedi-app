import type {
	ClassNeedsResponse,
	ClassNeedsSendOk,
	ClassNeedsSetResponse,
	ClassNeedsStageRequest,
	ClassNeedsStageResponse,
	ClassNeedsStudentRequest,
	ClassNeedsTeacherRequest,
} from '@freedi/shared-types';
import type { HttpsCallableOptions } from 'firebase/functions';
import { call } from '../classroom/api';
import { isExpectedRefusal } from '../classroom/turnMoment';

/** The needs game's callables. A refusal is an answer (`ok: false`), not an error. */

/** "The time is up" from a device that slept while its game was deleted: there is no class to move. */
function isNudgeOfDeletedGame(error: unknown): boolean {
	return (error as { code?: unknown } | null)?.code === 'functions/not-found';
}

/** Only the nudge may miss its game: any other action on a missing game is a failure to report. */
const isExpectedFor =
	({ action }: { action: string }) =>
	(error: unknown): boolean =>
		isExpectedRefusal(error) || (action === 'nudge' && isNudgeOfDeletedGame(error));

/**
 * A phone's network can lose an answer the server gave. After this long a quick press is given
 * up, so whoever sent it can send it again; without it the wait is the SDK's 70 seconds.
 */
const QUICK_ANSWER_MS = 15_000;

/** The server reads the text of these before it answers, with an AI: they keep the full wait. */
const TEXT_ACTIONS: ReadonlySet<ClassNeedsStudentRequest['action']> = new Set<
	ClassNeedsStudentRequest['action']
>(['sendNeed', 'askOwnQuestion', 'check', 'send', 'comment']);

const waitFor = ({
	action,
}: Pick<ClassNeedsStudentRequest, 'action'>): HttpsCallableOptions | undefined =>
	TEXT_ACTIONS.has(action) ? undefined : { timeout: QUICK_ANSWER_MS };

export function classNeedsTeacher(req: ClassNeedsTeacherRequest): Promise<ClassNeedsResponse> {
	return call('classNeedsTeacher', req, undefined, isExpectedFor(req));
}

/** What `send` answers in a game that rates: the entry check of the text is beside the "ok". */
export type ClassNeedsStudentResponse = ClassNeedsResponse | ClassNeedsSendOk;

export function classNeedsStudent(
	req: ClassNeedsStudentRequest,
): Promise<ClassNeedsStudentResponse> {
	return call('classNeedsStudent', req, waitFor(req), isExpectedFor(req));
}

/** "Hand me a set": the same callable, with how many proposals came and how many are left. */
export function classNeedsRateSet(mainId: string): Promise<ClassNeedsSetResponse> {
	const req = { action: 'rateSet', mainId } as const;

	return call('classNeedsStudent', req, waitFor(req));
}

export function classNeedsStage(req: ClassNeedsStageRequest): Promise<ClassNeedsStageResponse> {
	return call('classNeedsStage', req);
}
