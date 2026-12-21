import type { Statement } from '@freedi/shared-types';

/**
 * Where a lesson sits in plan > game > lesson (docs/ia/join-class-lesson-plan.md 2, 11.11).
 * A lesson made from a game carries `statementSettings.classLesson`. An old lesson
 * (made before plans, not yet moved by the migration) has none: it reads as a plan of
 * its own, `planId = gameId = its own id`, with no class.
 */
export interface LessonLink {
	planId: string;
	gameId: string;
	classId: string | null;
	/** The class's name when the lesson started; empty for "no class" and for old lessons. */
	className: string;
	/** The name the teacher gave the lesson when starting it; '' for old lessons. */
	lessonName: string;
	/**
	 * The extra title inside a name the server composed ("<plan> - <class> - <extra>"), '' when
	 * she added none; null when the name was not composed (an older lesson's free text).
	 */
	extraTitle: string | null;
	/** True for a lesson with no `classLesson`. */
	legacy: boolean;
}

export function linkOf(lesson: Pick<Statement, 'statementId' | 'statementSettings'>): LessonLink {
	const link = lesson.statementSettings?.classLesson;
	if (!link) {
		return {
			planId: lesson.statementId,
			gameId: lesson.statementId,
			classId: null,
			className: '',
			lessonName: '',
			extraTitle: null,
			legacy: true,
		};
	}

	return {
		planId: link.planId,
		gameId: link.gameId,
		classId: link.classId ?? null,
		className: link.className ?? '',
		lessonName: link.lessonName?.trim() ?? '',
		extraTitle: typeof link.extraTitle === 'string' ? link.extraTitle.trim() : null,
		legacy: false,
	};
}

/**
 * What the teacher calls this lesson: the name she gave it, else the lesson's own title
 * (the game's title, which students see). Old lessons have no name and read as today.
 */
export function lessonNameOf(
	lesson: Pick<Statement, 'statementId' | 'statementSettings' | 'statement'>,
): string {
	return linkOf(lesson).lessonName || lesson.statement;
}

/**
 * The class a lesson is held with, as the teacher bar names it: trimmed; '' for a lesson with
 * no class and for an old lesson (the bar then says "no class").
 */
export function classNameOf(lesson: Pick<Statement, 'statementId' | 'statementSettings'>): string {
	return linkOf(lesson).className.trim();
}

/** The plan screen (the console's and the game screen's back target). */
export function planPathOf(planId: string): string {
	return `/t/plans/${planId}`;
}

/** The game screen. */
export function gamePathOf(planId: string, gameId: string): string {
	return `/t/plans/${planId}/games/${gameId}`;
}

/** One class's lessons (docs/ia/join-class-teacher-home.md 4); `__none` for lessons with no class. */
export function classPathOf(classId: string): string {
	return `/t/classes/${encodeURIComponent(classId)}`;
}

/** "משחקים" with "עם איזו כיתה משחקים?" open for this activity: the one way from planning to playing. */
export function startPathOf(planId: string, gameId: string): string {
	return `/t?start=${planId}&game=${gameId}`;
}
