import m from 'mithril';
import {
	CLASS_COMPARISONS_COLLECTION,
	CLASS_GROUP_PROPOSALS_COLLECTION,
	CLASS_NEED_CHOICES_COLLECTION,
	CLASS_PROPOSAL_RATINGS_COLLECTION,
	CLASS_RAW_NEEDS_COLLECTION,
	needsStudentDocId,
} from '@freedi/shared-types';
import type {
	ClassComparison,
	ClassGroupProposal,
	ClassNeedChoice,
	ClassNeedsGame,
	ClassProposalRatings,
	ClassRawNeed,
} from '@freedi/shared-types';
import { db, doc } from '../firebase';
import type { Unsubscribe } from '../firebase';
import { CLASS_LISTENER_KINDS, resilientOnSnapshot } from '../resilientListeners';
import { getUserState, waitForAuthReady } from '../user';

/** What this student and their group made, live. No other group may read these docs. */

/** `undefined` until the first answer, `null` when there is none. */
export interface Mine<T> {
	value: T | null | undefined;
	stop: Unsubscribe;
}

function listen<T>(
	mine: Mine<T>,
	kind: string,
	collectionName: string,
	docId: string,
): Unsubscribe {
	return resilientOnSnapshot(kind, doc(db, collectionName, docId), (snap) => {
		mine.value = snap.exists() ? (snap.data() as T) : null;
		m.redraw();
	});
}

function watchOne<T>(kind: string, collectionName: string, docId: string): Mine<T> {
	const mine: Mine<T> = { value: undefined, stop: () => undefined };
	mine.stop = listen(mine, kind, collectionName, docId);

	return mine;
}

/**
 * A reload draws the step from the game kept on the phone, which can be before the sign-in is
 * back: the listener then starts when it is. Without that the screen waits for ever.
 */
function watchMine<T>(kind: string, collectionName: string, mainId: string): Mine<T> {
	let stopped = false;
	let stopListening: Unsubscribe = () => undefined;
	const mine: Mine<T> = {
		value: undefined,
		stop: () => {
			stopped = true;
			stopListening();
		},
	};
	const start = (): void => {
		const uid = getUserState().user?.uid;
		if (!uid || stopped) return;
		stopListening = listen(mine, kind, collectionName, needsStudentDocId(mainId, uid));
	};
	if (getUserState().user) start();
	else void waitForAuthReady().then(start);

	return mine;
}

export const watchMyNeed = (mainId: string): Mine<ClassRawNeed> =>
	watchMine(CLASS_LISTENER_KINDS.myNeed, CLASS_RAW_NEEDS_COLLECTION, mainId);

export const watchMyChoice = (mainId: string): Mine<ClassNeedChoice> =>
	watchMine(CLASS_LISTENER_KINDS.myNeedChoice, CLASS_NEED_CHOICES_COLLECTION, mainId);

export const watchMyComparison = (mainId: string): Mine<ClassComparison> =>
	watchMine(CLASS_LISTENER_KINDS.myComparison, CLASS_COMPARISONS_COLLECTION, mainId);

/** What the server handed this student to rate, and the faces they gave. */
export const watchMyRatings = (mainId: string): Mine<ClassProposalRatings> =>
	watchMine(CLASS_LISTENER_KINDS.myRatings, CLASS_PROPOSAL_RATINGS_COLLECTION, mainId);

export const watchGroupProposal = (tableId: string): Mine<ClassGroupProposal> =>
	watchOne(CLASS_LISTENER_KINDS.groupProposal, CLASS_GROUP_PROPOSALS_COLLECTION, tableId);

type Versioned = Pick<ClassNeedsGame, 'needs' | 'needsVersion'>;

/** The class need my sentence joined, in the needs of this mix. */
export function myNeedId(need: ClassRawNeed | null | undefined, game: Versioned): string | null {
	return need?.needsVersion === game.needsVersion ? (need.classNeedId ?? null) : null;
}

/** My picks among the needs of this mix; what I picked among older ones counts no more. */
export function myPicks(choice: ClassNeedChoice | null | undefined, game: Versioned): string[] {
	if (choice?.needsVersion !== game.needsVersion) return [];

	return choice.ranked.filter((id) => game.needs.some(({ needId }) => needId === id));
}
