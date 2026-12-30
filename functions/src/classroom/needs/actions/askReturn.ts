/* eslint-disable @typescript-eslint/no-unused-vars -- the stub keeps the final signature; drop with it */
import type { Firestore } from 'firebase-admin/firestore';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';

/** A student who is not seated says they were already in the game: a claim for the teacher. */
export function askReturn(
	firestore: Firestore,
	press: { mainId: string; uid: string; now: number },
	name: string,
): Promise<ClassNeedsResponse> {
	// Lane 1: replace.
	return Promise.reject(new ClassroomError('unimplemented', 'Not built yet'));
}
