import type { ClassPlan } from '@freedi/shared-types';
import { subscribeToClassPlans } from './classPlans';
import { subscribeToClassLessons, type ClassLessonEntry } from './joinSubscriptions';
import type { Unsubscribe } from './firebase';
import { createGamePlaces } from './needs/gamePlaces';
import { setPlanCovers } from './planCovers';
import { markPlanless } from './planTree';
import { onBeforeSignOut } from './user';

/**
 * The teacher's whole library as the home and the plan screen read it: the plan docs
 * and the lessons, live. `ready` is true once both have answered at least once.
 */
export interface TeacherLibrary {
	plans: ClassPlan[];
	lessons: ClassLessonEntry[];
	ready: boolean;
}

/** How long the listeners stay open with no screen reading (covers going from the home to a plan). */
export const LIBRARY_LINGER_MS = 5000;

type LibraryCallback = (library: TeacherLibrary) => void;

interface SharedLibrary {
	uid: string;
	stop: Unsubscribe;
	callbacks: Set<LibraryCallback>;
	latest: TeacherLibrary | null;
	lingerTimer: ReturnType<typeof setTimeout> | null;
}

let shared: SharedLibrary | null = null;

function closeShared(): void {
	if (!shared) return;
	if (shared.lingerTimer) clearTimeout(shared.lingerTimer);
	shared.stop();
	shared = null;
}

function openShared(uid: string): SharedLibrary {
	let plans: ClassPlan[] = [];
	let lessons: ClassLessonEntry[] = [];
	let plansReady = false;
	let lessonsReady = false;
	const created: SharedLibrary = {
		uid,
		stop: () => undefined,
		callbacks: new Set(),
		latest: null,
		lingerTimer: null,
	};
	const emit = (): void => {
		const library: TeacherLibrary = {
			plans,
			lessons: markPlanless(places.placed(lessons), plans),
			ready: plansReady && lessonsReady,
		};
		created.latest = library;
		setPlanCovers(plans);
		for (const callback of [...created.callbacks]) callback(library);
	};
	const places = createGamePlaces(emit);
	const stopPlans = subscribeToClassPlans(uid, (next) => {
		plans = next;
		plansReady = true;
		emit();
	});
	const stopLessons = subscribeToClassLessons(uid, (next) => {
		lessons = next;
		lessonsReady = true;
		places.follow(next);
		emit();
	});
	// Signing out cannot wait for the last screen to leave and the linger to end.
	const stopSignOutWatch = onBeforeSignOut(() => {
		if (shared === created) closeShared();
	});
	created.stop = () => {
		stopSignOutWatch();
		stopPlans();
		stopLessons();
		places.stop();
	};

	return created;
}

/**
 * Watch the library. The home and the plan screen read the same two queries, so there is one
 * pair of listeners for the teacher: a second reader gets the last answer at once and opens
 * nothing, and the listeners close after the last reader left and a moment has passed.
 */
export function watchLibrary(uid: string, onChange: LibraryCallback): Unsubscribe {
	if (shared && shared.uid !== uid) closeShared();
	if (!shared) shared = openShared(uid);
	const mine = shared;
	if (mine.lingerTimer) {
		clearTimeout(mine.lingerTimer);
		mine.lingerTimer = null;
	}
	mine.callbacks.add(onChange);
	if (mine.latest) onChange(mine.latest);

	return () => {
		mine.callbacks.delete(onChange);
		if (mine.callbacks.size > 0 || shared !== mine) return;
		mine.lingerTimer = setTimeout(() => {
			if (shared === mine && mine.callbacks.size === 0) closeShared();
		}, LIBRARY_LINGER_MS);
	};
}
