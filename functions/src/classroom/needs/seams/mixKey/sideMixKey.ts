import { SIDE_MAX, SIDE_MIN, campOf } from '@freedi/shared-types';
import { ClassroomError } from '../../../classroomErrors';
import { classSideRef, lockSides, sidesOf } from '../../../classSides';
import { subscriptionRef } from '../../../classroomAccess';
import type { MixBucket, MixKeySeam } from '../types';

/** Kind A mixes by side: every group holds students who stand in different places. */

const MIDDLE = 'center';

export const sideMixKey: MixKeySeam = {
	bucketOrder: ['a', 'b', MIDDLE],

	async bucketsOf(firestore, mainId, students, getAll) {
		const sides = await sidesOf(firestore, mainId, students, getAll);

		return new Map(
			[...sides].map(([uid, { camp, side }]): [string, MixBucket] => [
				uid,
				{ bucket: camp ?? MIDDLE, strength: side },
			]),
		);
	},

	readLate({ side }) {
		if (side === undefined || side === null) return null;
		if (typeof side !== 'number' || !(side >= SIDE_MIN && side <= SIDE_MAX)) {
			throw new ClassroomError('invalid-argument', 'side must be a number on the slider');
		}

		return { bucket: campOf(side), strength: side };
	},

	storeLate(tx, firestore, { mainId, uid, now }, { bucket, strength }) {
		tx.set(
			classSideRef(firestore, mainId, uid),
			{ userId: uid, mainId, side: strength, camp: bucket, lastUpdate: now },
			{ merge: true },
		);
		tx.update(subscriptionRef(firestore, mainId, uid), { sidePickedAt: now });
	},

	afterSeating: lockSides,
};
