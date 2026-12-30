/* eslint-disable @typescript-eslint/no-unused-vars -- the stub keeps the final signature; drop with it */
import type { Firestore } from 'firebase-admin/firestore';
import type { ApproveProposalsChoice, ClassNeedsApproveResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';

/** The teacher lets proposals into the rating; `passed` also opens it (spec 2.4). */
export function approveProposals(
	firestore: Firestore,
	press: { mainId: string; now: number },
	choice: ApproveProposalsChoice,
): Promise<ClassNeedsApproveResponse> {
	// Lane 3: replace.
	return Promise.reject(new ClassroomError('unimplemented', 'Not built yet'));
}
