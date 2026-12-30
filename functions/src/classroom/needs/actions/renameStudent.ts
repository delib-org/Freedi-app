/* eslint-disable @typescript-eslint/no-unused-vars -- the stub keeps the final signature; drop with it */
import type { Firestore } from 'firebase-admin/firestore';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';

/** The teacher fixes a student's name. */
export function renameStudent(
	firestore: Firestore,
	press: { mainId: string; now: number },
	change: { uid: string; name: string },
): Promise<ClassNeedsResponse> {
	// Lane 1: replace.
	return Promise.reject(new ClassroomError('unimplemented', 'Not built yet'));
}
