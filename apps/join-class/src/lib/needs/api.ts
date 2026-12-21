import type {
	ClassNeedsResponse,
	ClassNeedsStudentRequest,
	ClassNeedsTeacherRequest,
} from '@freedi/shared-types';
import { call } from '../classroom/api';

/** The needs game's callables. A refusal is an answer (`ok: false`), not an error. */

export function classNeedsTeacher(req: ClassNeedsTeacherRequest): Promise<ClassNeedsResponse> {
	return call('classNeedsTeacher', req);
}

export function classNeedsStudent(req: ClassNeedsStudentRequest): Promise<ClassNeedsResponse> {
	return call('classNeedsStudent', req);
}
