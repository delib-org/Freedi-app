import m from 'mithril';
import { CLASS_AWAY_MARKS_COLLECTION } from '@freedi/shared-types';
import type { ClassAwayMark } from '@freedi/shared-types';
import { collection, db, query, where } from '../firebase';
import type { Unsubscribe } from '../firebase';
import { CLASS_LISTENER_KINDS, resilientOnSnapshot } from '../resilientListeners';

/** Which phones are away from the game, live, for the teacher's private page only. */

/** `null` until they are read. */
export const awayMarks: { all: ClassAwayMark[] | null } = { all: null };

export function watchAwayMarks(mainId: string): Unsubscribe {
	awayMarks.all = null;
	const stop = resilientOnSnapshot(
		CLASS_LISTENER_KINDS.awayMarks,
		query(collection(db, CLASS_AWAY_MARKS_COLLECTION), where('mainId', '==', mainId)),
		(snap) => {
			awayMarks.all = snap.docs.map((found) => found.data() as ClassAwayMark);
			m.redraw();
		},
	);

	return () => {
		stop();
		awayMarks.all = null;
	};
}
