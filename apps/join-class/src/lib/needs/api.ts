import type {
	ClassNeedsResponse,
	ClassNeedsSendOk,
	ClassNeedsSetResponse,
	ClassNeedsStageRequest,
	ClassNeedsStageResponse,
	ClassNeedsStudentRequest,
	ClassNeedsTeacherRequest,
} from '@freedi/shared-types';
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

export function classNeedsTeacher(req: ClassNeedsTeacherRequest): Promise<ClassNeedsResponse> {
	return call('classNeedsTeacher', req, undefined, isExpectedFor(req));
}

/** What `send` answers in a game that rates: the entry check of the text is beside the "ok". */
export type ClassNeedsStudentResponse = ClassNeedsResponse | ClassNeedsSendOk;

export function classNeedsStudent(
	req: ClassNeedsStudentRequest,
): Promise<ClassNeedsStudentResponse> {
	return call('classNeedsStudent', req, undefined, isExpectedFor(req));
}

/** "Hand me a set": the same callable, with how many proposals came and how many are left. */
export function classNeedsRateSet(mainId: string): Promise<ClassNeedsSetResponse> {
	return call('classNeedsStudent', { action: 'rateSet', mainId });
}

export function classNeedsStage(req: ClassNeedsStageRequest): Promise<ClassNeedsStageResponse> {
	return call('classNeedsStage', req);
}
