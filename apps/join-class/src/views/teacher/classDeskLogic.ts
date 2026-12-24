import { FILTER_NO_CLASS } from '@/lib/planTree';
import type { SchoolClass, TeacherSchool } from '@/lib/teacherClasses';
import type { ClassGroup } from '@/lib/teacherHomeLists';

/**
 * The pure rules of the class desk (docs/ia/join-class-teacher-home.md 16): which class cards
 * the home shows, and what the "new class" form must have before it is sent.
 */

/**
 * The home's class cards. Classes come from two places: the games played (a card per class,
 * classes of her own included) and the school's class list. An archived class has no card; an
 * active class with no game yet has one; a school class shows its name as it is now.
 * "No class" stays last.
 */
export function classCardsOf(
	fromGames: readonly ClassGroup[],
	schoolClasses: readonly SchoolClass[],
): ClassGroup[] {
	const byId = new Map(schoolClasses.map((c) => [c.classId, c]));
	const cards = fromGames
		.filter((g) => !byId.get(g.id)?.archived)
		.map((g) => ({ ...g, name: byId.get(g.id)?.name ?? g.name }));
	const shown = new Set(cards.map((g) => g.id));
	const unplayed = schoolClasses
		.filter((c) => !c.archived && !shown.has(c.classId))
		.map((c): ClassGroup => ({ id: c.classId, name: c.name, count: 0, lastAt: 0 }));
	const real = [...cards.filter((g) => g.id !== FILTER_NO_CLASS), ...unplayed];

	return [...real, ...cards.filter((g) => g.id === FILTER_NO_CLASS)];
}

export type NewClassError = 'name' | 'school';

/** What is missing from the "new class" form, or null when it can be sent. */
export function newClassErrorOf(
	name: string,
	schoolId: string,
	schools: readonly TeacherSchool[],
): NewClassError | null {
	if (!name.trim()) return 'name';
	if (schools.length > 1 && !schools.some((s) => s.schoolId === schoolId)) return 'school';

	return null;
}

/** The school a new class goes to: the chosen one, or her only school. */
export function schoolForNewClass(
	schoolId: string,
	schools: readonly TeacherSchool[],
): string | undefined {
	if (schools.length === 1) return schools[0].schoolId;

	return schools.find((s) => s.schoolId === schoolId)?.schoolId;
}
