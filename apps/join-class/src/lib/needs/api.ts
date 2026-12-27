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

/** The needs game's callables. A refusal is an answer (`ok: false`), not an error. */

export function classNeedsTeacher(req: ClassNeedsTeacherRequest): Promise<ClassNeedsResponse> {
	return call('classNeedsTeacher', req);
}

/** What `send` answers in a game that rates: the entry check of the text is beside the "ok". */
export type ClassNeedsStudentResponse = ClassNeedsResponse | ClassNeedsSendOk;

export function classNeedsStudent(
	req: ClassNeedsStudentRequest,
): Promise<ClassNeedsStudentResponse> {
	return call('classNeedsStudent', req);
}

/** "Hand me a set": the same callable, with how many proposals came and how many are left. */
export function classNeedsRateSet(mainId: string): Promise<ClassNeedsSetResponse> {
	return call('classNeedsStudent', { action: 'rateSet', mainId });
}

export function classNeedsStage(req: ClassNeedsStageRequest): Promise<ClassNeedsStageResponse> {
	return call('classNeedsStage', req);
}
