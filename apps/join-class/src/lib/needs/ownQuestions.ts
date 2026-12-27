import m from 'mithril';
import { CLASS_OWN_QUESTIONS_COLLECTION } from '@freedi/shared-types';
import type { ClassOwnQuestion } from '@freedi/shared-types';
import { collection, db, query, where } from '../firebase';
import type { Unsubscribe } from '../firebase';
import { CLASS_LISTENER_KINDS, resilientOnSnapshot } from '../resilientListeners';

/** The questions students wrote for their groups, live, for the teacher only: the rules refuse everyone else. */

/** `null` until they are read. In the order they were sent. */
export const ownQuestions: { all: ClassOwnQuestion[] | null } = { all: null };

export function watchOwnQuestions(mainId: string): Unsubscribe {
	ownQuestions.all = null;
	const stop = resilientOnSnapshot(
		CLASS_LISTENER_KINDS.ownQuestions,
		query(collection(db, CLASS_OWN_QUESTIONS_COLLECTION), where('mainId', '==', mainId)),
		(snap) => {
			ownQuestions.all = snap.docs
				.map((found) => found.data() as ClassOwnQuestion)
				.sort((a, b) => a.sentAt - b.sentAt);
			m.redraw();
		},
	);

	return () => {
		stop();
		ownQuestions.all = null;
	};
}
