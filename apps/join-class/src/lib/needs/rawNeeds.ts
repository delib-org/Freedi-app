import m from 'mithril';
import { CLASS_RAW_NEEDS_COLLECTION } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassRawNeed } from '@freedi/shared-types';
import { classState } from '../classroom/classState';
import { collection, db, query, where } from '../firebase';
import type { Unsubscribe } from '../firebase';
import { CLASS_LISTENER_KINDS, resilientOnSnapshot } from '../resilientListeners';

/** The sentences the students wrote, live, for the teacher only: the rules refuse everyone else. */

export interface RawNeed {
	id: string;
	need: ClassRawNeed;
}

let heard: RawNeed[] | null = null;

/** Phones whose student went on elsewhere: what is still written under them does not count. */
const retired = (): Set<string> =>
	new Set(
		classState.roster
			.filter(({ seatMovedAt }) => typeof seatMovedAt === 'number')
			.map(({ userId }) => userId),
	);

/** `null` until they are read. In the order they were sent. */
export const rawNeeds: { all: RawNeed[] | null } = {
	get all() {
		if (heard === null) return null;
		const gone = retired();

		return heard.filter(({ need }) => !gone.has(need.uid));
	},
	set all(next: RawNeed[] | null) {
		heard = next;
	},
};

export function watchRawNeeds(mainId: string): Unsubscribe {
	rawNeeds.all = null;
	const stop = resilientOnSnapshot(
		CLASS_LISTENER_KINDS.rawNeeds,
		query(collection(db, CLASS_RAW_NEEDS_COLLECTION), where('mainId', '==', mainId)),
		(snap) => {
			rawNeeds.all = snap.docs
				.map((found) => ({ id: found.id, need: found.data() as ClassRawNeed }))
				.sort((a, b) => a.need.sentAt - b.need.sentAt);
			m.redraw();
		},
	);

	return () => {
		stop();
		rawNeeds.all = null;
	};
}

/** The sentences of one class need; `null` asks for those that joined none. */
export function sentencesOf(
	game: Pick<ClassNeedsGame, 'needsVersion'>,
	needId: string | null,
): RawNeed[] {
	return (rawNeeds.all ?? []).filter(({ need }) => {
		const joined = need.needsVersion === game.needsVersion ? need.classNeedId : undefined;

		return (joined ?? null) === needId;
	});
}

/** Read by this mix, and joined to no need. One sent after the mix is not among them. */
export function unassignedOf(game: Pick<ClassNeedsGame, 'needsVersion'>): RawNeed[] {
	return sentencesOf(game, null).filter(({ need }) => need.needsVersion === game.needsVersion);
}
