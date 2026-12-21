import type { ClassPlan } from '@freedi/shared-types';
import type { ClassLessonEntry } from './joinSubscriptions';
import { FILTER_NO_CLASS, classIdOf, isOwnClassId, isRemoved } from './planTree';

export { classIdOf };

/**
 * The lists of the teacher's home that are not plans (docs/ia/join-class-teacher-home.md 4, 8, 12):
 * the current lessons (the ones to continue), the other recent lessons, the classes the lessons
 * were held with, and one class's lessons. Pure.
 *
 * "Archived" is the removal flag (`removedAt`); an ended lesson of an archived plan is reached
 * through that plan in the archive, so it is left out here; one that is not over stays.
 */

/** A lesson counts as recent (and one not started yet as current) for this many days. */
export const RECENT_DAYS = 7;
/** At most this many recent lessons on the home. */
export const RECENT_MAX = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

type Lesson = Pick<
	ClassLessonEntry,
	'id' | 'status' | 'stepIndex' | 'openedInClass' | 'removedAt' | 'link' | 'createdAt'
>;

/** Running: past its first step and not ended (live), or paused, or kept open for students. */
export function isRunning(entry: Pick<ClassLessonEntry, 'status' | 'stepIndex'>): boolean {
	if (entry.status === 'paused' || entry.status === 'open') return true;

	return entry.status === 'live' && entry.stepIndex > 0;
}

/**
 * The lessons on the lists: not archived themselves, and not an ended lesson of an archived plan.
 * A lesson that is not over (live, paused, open) always stays listed, whatever its plan, so a
 * teacher never loses sight of a class that is still playing.
 */
export function listedLessons<T extends Lesson>(
	entries: readonly T[],
	planDocs: readonly Pick<ClassPlan, 'planId' | 'removedAt'>[],
): T[] {
	const archivedPlans = new Set(planDocs.filter(isRemoved).map((p) => p.planId));

	return entries.filter(
		(e) => !isRemoved(e) && (e.status !== 'ended' || !archivedPlans.has(e.link.planId)),
	);
}

function openedRecently(entry: Pick<ClassLessonEntry, 'openedInClass'>, now: number): boolean {
	return now - entry.openedInClass <= RECENT_DAYS * DAY_MS;
}

/**
 * Current: a lesson the teacher is likely coming back for. One that is running, however old,
 * or one made or opened in the last RECENT_DAYS days and not started yet.
 */
export function isCurrent(
	entry: Pick<ClassLessonEntry, 'status' | 'stepIndex' | 'openedInClass'>,
	now: number,
): boolean {
	if (isRunning(entry)) return true;

	return entry.status === 'live' && openedRecently(entry, now);
}

/** Every current lesson, none cut: running ones first, then the most recently opened. */
export function currentLessons<T extends Lesson>(listed: readonly T[], now: number): T[] {
	return listed
		.filter((e) => isCurrent(e, now))
		.sort((a, b) => {
			const running = Number(isRunning(b)) - Number(isRunning(a));

			return running !== 0 ? running : b.openedInClass - a.openedInClass;
		});
}

/** The other lessons of the last RECENT_DAYS days (the current ones have their own place). */
export function recentLessons<T extends Lesson>(listed: readonly T[], now: number): T[] {
	return listed
		.filter((e) => !isCurrent(e, now) && openedRecently(e, now))
		.sort((a, b) => b.openedInClass - a.openedInClass)
		.slice(0, RECENT_MAX);
}

/** What the home shows of the games: the one to go back into, and the cards under it. */
export interface HomeGames<T> {
	/** The game being played now: the large banner. Null when none has begun. */
	banner: T | null;
	/** The other games that are being played or wait to start, then the recent ones. */
	cards: T[];
	/** Every game on the lists, the banner's included. */
	total: number;
}

/**
 * The home's games. `all` is "כל המשחקים": the older ones join the cards, newest first.
 */
export function homeGames<T extends Lesson>(
	listed: readonly T[],
	now: number,
	all: boolean,
): HomeGames<T> {
	const current = currentLessons(listed, now);
	const banner = current.find(isRunning) ?? null;
	const rest = all
		? listed.filter((e) => !isCurrent(e, now)).sort((a, b) => b.openedInClass - a.openedInClass)
		: recentLessons(listed, now);

	return {
		banner,
		cards: [...current.filter((e) => e !== banner), ...rest],
		total: listed.length,
	};
}

export interface ClassGroup {
	/** The school class id, the id of a class of her own, or FILTER_NO_CLASS for no class. */
	id: string;
	/** The class name as the newest lesson recorded it ('' for no class). */
	name: string;
	count: number;
	/** When the newest lesson was held (its `createdAt`, ms), the date its row shows. */
	lastAt: number;
}

/** One group per class the lessons were held with; the most recently used first, "no class" last. */
export function classGroups(listed: readonly Lesson[]): ClassGroup[] {
	const groups = new Map<string, ClassGroup>();
	for (const lesson of listed) {
		const id = classIdOf(lesson);
		const known = groups.get(id);
		const newer = !known || lesson.createdAt > known.lastAt;
		groups.set(id, {
			id,
			name: newer ? lesson.link.className.trim() : (known?.name ?? ''),
			count: (known?.count ?? 0) + 1,
			lastAt: newer ? lesson.createdAt : (known?.lastAt ?? 0),
		});
	}

	return [...groups.values()].sort((a, b) => {
		const noClass = Number(a.id === FILTER_NO_CLASS) - Number(b.id === FILTER_NO_CLASS);

		return noClass !== 0 ? noClass : b.lastAt - a.lastAt;
	});
}

/**
 * The class cards say something only once a lesson was held with a real class: "no class"
 * alone would repeat the lessons already on the page.
 */
export function hasRealClass(groups: readonly ClassGroup[]): boolean {
	return groups.some((g) => g.id !== FILTER_NO_CLASS);
}

/** One class's lessons, newest first. */
export function lessonsWithClass<T extends Lesson>(listed: readonly T[], classId: string): T[] {
	return listed.filter((l) => classIdOf(l) === classId).sort((a, b) => b.createdAt - a.createdAt);
}

export type When = { kind: 'today' } | { kind: 'yesterday' } | { kind: 'date'; ms: number };

function dayStart(ms: number): number {
	const d = new Date(ms);
	d.setHours(0, 0, 0, 0);

	return d.getTime();
}

/** Today, yesterday, or a date, by the teacher's own calendar day. */
export function whenOf(ms: number, now: number): When {
	const days = Math.round((dayStart(now) - dayStart(ms)) / DAY_MS);
	if (days <= 0) return { kind: 'today' };
	if (days === 1) return { kind: 'yesterday' };

	return { kind: 'date', ms };
}

/** Between the game and the extra title on a row. */
const WHAT_SEPARATOR = ' · ';

/**
 * What the lesson is, for a row that already leads with its class. A composed name
 * ("<plan> - <class> - <extra>") would repeat the class, so the row shows the game and the
 * extra title. An older free-text name is shown as given, unless it is only the suggested
 * "<game> with <class>".
 */
export function lessonWhatOf(entry: Pick<ClassLessonEntry, 'title' | 'link'>): string {
	const given = entry.link.lessonName.trim();
	const game = entry.title.trim();
	const extra = entry.link.extraTitle;
	if (extra !== null) return extra ? `${game}${WHAT_SEPARATOR}${extra}` : game;
	const cls = entry.link.className.trim();
	if (!given) return game;
	const suggested = given.startsWith(game) && (cls === '' || given.endsWith(cls));

	return suggested ? game : given;
}

/**
 * What tells this lesson from the others of its own game: the extra title the teacher typed, or
 * an older free-text name. '' when there is nothing more than the game. For rows on a page that
 * already names the plan and the game.
 */
export function lessonExtraOf(entry: Pick<ClassLessonEntry, 'title' | 'link'>): string {
	const extra = entry.link.extraTitle;
	if (extra !== null) return extra.trim();
	const what = lessonWhatOf(entry);

	return what === entry.title.trim() ? '' : what;
}

/** The teacher's active classes as the class screen knows them: a list, still loading, or failed. */
export type KnownClasses = readonly { classId: string; name: string }[] | 'loading' | 'error';

export interface ClassScreen {
	/** The page title: the class's name, '' while not known. */
	name: string;
	/** "+ שיעור עם כיתה" with this class: a school class of hers, a class of her own, or "no class". */
	canStart: boolean;
	/** No such class of hers and no lesson with it: "class not found". */
	notFound: boolean;
}

/**
 * What `/t/classes/:classId` shows. A class she left (or that was archived) still lists its
 * lessons, without "+ lesson"; an id that is neither hers nor on any lesson is "not found".
 */
export function classScreenOf(
	classId: string,
	lessons: readonly Pick<ClassLessonEntry, 'link'>[],
	classes: KnownClasses,
): ClassScreen {
	if (classId === FILTER_NO_CLASS) return { name: '', canStart: true, notFound: false };
	const mine = Array.isArray(classes) ? classes.find((c) => c.classId === classId) : undefined;
	const fromLesson = lessons[0]?.link.className.trim() ?? '';
	const known = classes !== 'loading';
	// A class of her own is only the name on its lessons: with a lesson it exists and is hers.
	const own = isOwnClassId(classId) && lessons.length > 0;

	return {
		name: mine?.name ?? fromLesson,
		canStart: mine !== undefined || own,
		notFound: known && !mine && lessons.length === 0,
	};
}
