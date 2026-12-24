import { describe, expect, it, vi } from 'vitest';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { FILTER_ALL } from '@/lib/planTree';

vi.mock('@/lib/i18n', () => ({ t: (key: string): string => key }));

import { effectiveClassFilter } from '../planClassFilter';

const lesson = (id: string, classId: string): ClassLessonEntry => ({
	id,
	title: 'game',
	openedInClass: 1,
	status: 'ended',
	stepIndex: 0,
	stepCount: 9,
	createdAt: 1,
	link: {
		planId: 'p',
		gameId: 'g',
		classId,
		className: classId,
		lessonName: '',
		extraTitle: null,
		legacy: false,
	},
});

describe('effectiveClassFilter', () => {
	it('keeps a chosen class while the filter row shows it', () => {
		expect(effectiveClassFilter([lesson('a', 'c1'), lesson('b', 'c2')], 'c1')).toBe('c1');
	});

	it('clears the filter once the row hides (one class left)', () => {
		expect(effectiveClassFilter([lesson('b', 'c2')], 'c1')).toBe(FILTER_ALL);
		expect(effectiveClassFilter([lesson('a', 'c1')], 'c1')).toBe(FILTER_ALL);
	});

	it('clears a chosen class that has no lessons any more', () => {
		const left = [lesson('b', 'c2'), lesson('c', 'c3')];
		expect(effectiveClassFilter(left, 'c1')).toBe(FILTER_ALL);
	});
});
