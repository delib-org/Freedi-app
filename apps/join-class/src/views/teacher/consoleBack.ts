import type { Statement } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { classNameOf } from '@/lib/lessonLinks';
import { getMainStatement } from '@/lib/store';
import { TEACHER_HOME_PATH } from './TeacherBackBar';

/**
 * The way back from a game (docs/ia/join-class-game-planning.md 5): a game belongs to "משחקים",
 * so back is the teacher's home, whatever plan it was played from.
 */

export interface BackTarget {
	href: string;
	label: string;
}

/** The lesson on screen for the route's `mid` (any loaded lesson when there is no mid), or null. */
function loadedLesson(routeMid?: string): Statement | null {
	const loaded = getMainStatement();
	// a lesson left over from another route's mid is not this route's lesson
	const same = loaded && (!routeMid || loaded.statementId === routeMid);

	return same ? loaded : null;
}

/**
 * The class of the route's lesson for the teacher bar: undefined until the lesson is loaded
 * (nothing is shown rather than a wrong "no class"), '' for a lesson held with no class.
 */
export function lessonClassOf(routeMid?: string): string | undefined {
	const main = loadedLesson(routeMid);

	return main ? classNameOf(main) : undefined;
}

/** Where "back" goes from a game, and what it is called. */
export function gamesBack(): BackTarget {
	return { href: TEACHER_HOME_PATH, label: t('teacher.home.title') };
}
