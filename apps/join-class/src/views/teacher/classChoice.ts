import { cleanClassName } from '@freedi/shared-types';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { classIdOf, classKeyOf, isOwnClassId, isRemoved } from '@/lib/planTree';
import type { TeacherClass } from '@/lib/teacherClasses';

/**
 * The class field of "+ שיעור עם כיתה" (docs/ia/join-class-teacher-home.md 13): one typed name.
 * A name that matches a school class of hers is that class; any other name is a class of her
 * own, which is only the name on her lessons. Pure, so the rules are tested without the form.
 */

/** At most this many of her classes are offered under the field. */
export const CLASS_OPTIONS_MAX = 8;

type Lesson = Pick<ClassLessonEntry, 'link' | 'createdAt' | 'removedAt'>;

export interface ClassOption {
	/** The school class id, or the id of a class of her own (`own:<key>`). */
	id: string;
	name: string;
	/** True when one of her lessons was held with it. */
	used: boolean;
}

/** What is sent for the class: a school class, or a typed name with no class id. */
export interface ClassChoice {
	classId: string | null;
	className: string;
}

const newestFirst = (a: Lesson, b: Lesson): number => b.createdAt - a.createdAt;

/**
 * Her classes, the most recently used first: the classes of her lessons that are still hers (a
 * school class she teaches, or a class of her own), then school classes she has not used yet.
 */
export function classOptions(
	school: readonly TeacherClass[],
	lessons: readonly Lesson[],
): ClassOption[] {
	const schoolIds = new Set(school.map((c) => c.classId));
	const schoolKeys = new Map(school.map((c) => [classKeyOf(c.name), c]));
	const options = new Map<string, ClassOption>();
	for (const lesson of lessons.filter((l) => !isRemoved(l)).sort(newestFirst)) {
		const id = classIdOf(lesson);
		const name = lesson.link.className.trim();
		if (options.has(id) || !name) continue;
		if (isOwnClassId(id)) {
			// a name she typed that is now also a school class of hers is offered as that class
			const twin = schoolKeys.get(classKeyOf(name));
			if (twin) options.set(twin.classId, { id: twin.classId, name: twin.name, used: true });
			else options.set(id, { id, name, used: true });
		} else if (schoolIds.has(id)) {
			options.set(id, {
				id,
				name: school.find((c) => c.classId === id)?.name ?? name,
				used: true,
			});
		}
	}
	for (const c of school) {
		if (!options.has(c.classId)) {
			options.set(c.classId, { id: c.classId, name: c.name, used: false });
		}
	}

	return [...options.values()].slice(0, CLASS_OPTIONS_MAX);
}

/**
 * The name the field opens with: the class she came from (`preferred`: an id, or null for "no
 * class"), else the class of her most recent lesson. '' when there is none.
 */
export function defaultClassName(
	options: readonly ClassOption[],
	preferred: string | null | undefined,
): string {
	if (preferred === null) return '';
	if (preferred !== undefined) return options.find((o) => o.id === preferred)?.name ?? '';

	return options.find((o) => o.used)?.name ?? '';
}

/** The typed name as a choice; null when it is blank (the form asks for a name). */
export function resolveClass(text: string, school: readonly TeacherClass[]): ClassChoice | null {
	const className = cleanClassName(text);
	const key = classKeyOf(className);
	if (!key) return null;
	const match = school.find((c) => classKeyOf(c.name) === key);

	return match ? { classId: match.classId, className: match.name } : { classId: null, className };
}

/** The option the typed name stands for, so its pill reads as chosen. */
export function chosenOptionId(text: string, options: readonly ClassOption[]): string | null {
	const key = classKeyOf(text);
	if (!key) return null;

	return options.find((o) => classKeyOf(o.name) === key)?.id ?? null;
}
