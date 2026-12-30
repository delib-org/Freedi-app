/* eslint-disable @typescript-eslint/no-unused-vars -- the stub keeps the final signature; drop with it */
import type { Firestore } from 'firebase-admin/firestore';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';

/** The teacher sends a group's proposal, the one she read, back to it. */
export function returnProposal(
	firestore: Firestore,
	press: { mainId: string; tableId: string; now: number },
	hash: string,
): Promise<ClassNeedsResponse> {
	// Lane 3: replace.
	return Promise.reject(new ClassroomError('unimplemented', 'Not built yet'));
}
