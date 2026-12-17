import { describe, expect, it } from 'vitest';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import {
	CLASS_OPTIONS_MAX,
	chosenOptionId,
	classOptions,
	defaultClassName,
	resolveClass,
} from '../classChoice';

const SCHOOL = [
	{ classId: 'c1', name: 'ח׳1' },
	{ classId: 'c2', name: 'ט׳2' },
];

type Lesson = Pick<ClassLessonEntry, 'link' | 'createdAt' | 'removedAt'>;

function lesson(
	createdAt: number,
	classId: string | null,
	className: string,
	removedAt?: number,
): Lesson {
	return {
		createdAt,
		removedAt,
		link: {
			planId: 'p',
			gameId: 'g',
			classId,
			className,
			lessonName: '',
			extraTitle: null,
			legacy: false,
		},
	};
}

describe('classOptions', () => {
	it('lists the classes of her lessons, newest first, then school classes not used yet', () => {
		const options = classOptions(SCHOOL, [
			lesson(1, null, 'ט3'),
			lesson(3, 'c2', 'ט׳2'),
			lesson(2, null, 'ט׳3'),
		]);

		expect(options).toEqual([
			{ id: 'c2', name: 'ט׳2', used: true },
			{ id: 'own:ט3', name: 'ט׳3', used: true },
			{ id: 'c1', name: 'ח׳1', used: false },
		]);
	});

	it('leaves out archived lessons, lessons with no class and school classes no longer hers', () => {
		const options = classOptions(
			[],
			[lesson(3, 'gone', 'י׳1'), lesson(2, null, ''), lesson(1, null, 'ז1', 5)],
		);

		expect(options).toEqual([]);
	});

	it('offers a name she once typed as the school class of that name', () => {
		expect(classOptions(SCHOOL, [lesson(1, null, 'ח1')])[0]).toEqual({
			id: 'c1',
			name: 'ח׳1',
			used: true,
		});
	});

	it('offers at most CLASS_OPTIONS_MAX', () => {
		const many = Array.from({ length: CLASS_OPTIONS_MAX + 4 }, (_, i) =>
			lesson(i, null, `class ${i}`),
		);

		expect(classOptions([], many)).toHaveLength(CLASS_OPTIONS_MAX);
	});
});

describe('defaultClassName', () => {
	const options = classOptions(SCHOOL, [lesson(1, null, 'ט3')]);

	it('is the class of her most recent lesson', () => {
		expect(defaultClassName(options, undefined)).toBe('ט3');
	});

	it('is empty with no lesson yet, even when she has school classes', () => {
		expect(defaultClassName(classOptions(SCHOOL, []), undefined)).toBe('');
	});

	it('is the class she came from; empty for "no class" and for a class not hers', () => {
		expect(defaultClassName(options, 'c2')).toBe('ט׳2');
		expect(defaultClassName(options, 'own:ט3')).toBe('ט3');
		expect(defaultClassName(options, null)).toBe('');
		expect(defaultClassName(options, 'gone')).toBe('');
	});
});

describe('resolveClass', () => {
	it('a blank name is no choice', () => {
		expect(resolveClass('   ', SCHOOL)).toBeNull();
		expect(resolveClass("'", SCHOOL)).toBeNull();
	});

	it('a name of a school class of hers is that class, however the geresh is typed', () => {
		expect(resolveClass(" ט'2 ", SCHOOL)).toEqual({ classId: 'c2', className: 'ט׳2' });
		expect(resolveClass('ט2', SCHOOL)).toEqual({ classId: 'c2', className: 'ט׳2' });
	});

	it('any other name is a class of her own, kept as typed (one line, trimmed)', () => {
		expect(resolveClass('  ט  3 ', SCHOOL)).toEqual({ classId: null, className: 'ט 3' });
	});
});

describe('chosenOptionId', () => {
	it('finds the option the typed name stands for', () => {
		const options = classOptions(SCHOOL, [lesson(1, null, 'ט3')]);

		expect(chosenOptionId('ט׳3', options)).toBe('own:ט3');
		expect(chosenOptionId('ח1', options)).toBe('c1');
		expect(chosenOptionId('', options)).toBeNull();
		expect(chosenOptionId('אחרת', options)).toBeNull();
	});
});
