import type { Firestore } from 'firebase-admin/firestore';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';

/**
 * 'ownPace' games: the presses on a group's floor. The rules are pure, in shared `pace.ts`
 * (`takeFloor`, `endTurn`, `skipTurn`); each handler reads, asks them and writes in one transaction.
 */

export interface FloorPress {
	mainId: string;
	tableId: string;
	uid: string;
	/** The part of the step the group is at on the phone that pressed. */
	partIndex: number;
	now: number;
}

type FloorHandler = (firestore: Firestore, press: FloorPress) => Promise<ClassNeedsResponse>;

// Lane 2: replace the three.
const notBuilt: FloorHandler = () =>
	Promise.reject(new ClassroomError('unimplemented', 'Not built yet'));

export const takeFloor: FloorHandler = notBuilt;
export const endTurn: FloorHandler = notBuilt;
export const skipTurn: FloorHandler = notBuilt;
