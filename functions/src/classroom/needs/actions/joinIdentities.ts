/* eslint-disable @typescript-eslint/no-unused-vars -- the stub keeps the final signature; drop with it */
import type { Firestore } from 'firebase-admin/firestore';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';

/** Two identities of one student: everything moves from `heldUid` to `fromUid` (spec 2.5). */
export function joinIdentities(
	firestore: Firestore,
	press: { mainId: string; now: number },
	who: { fromUid: string; heldUid: string },
): Promise<ClassNeedsResponse> {
	// Lane 1: replace.
	return Promise.reject(new ClassroomError('unimplemented', 'Not built yet'));
}
