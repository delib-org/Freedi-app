import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Statement } from '@freedi/shared-types';

const store = vi.hoisted(() => ({ main: null as unknown }));

vi.mock('@/lib/store', () => ({ getMainStatement: () => store.main }));
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));

import { gamesBack, lessonClassOf } from '../consoleBack';

function lesson(statementId: string, planId?: string): Statement {
	return {
		statementId,
		statement: `lesson ${statementId}`,
		statementSettings: planId ? { classLesson: { planId, gameId: 'g1' } } : {},
	} as unknown as Statement;
}

describe('gamesBack', () => {
	it('a game belongs to "משחקים", whatever plan it was played from', () => {
		expect(gamesBack()).toEqual({ href: '/t', label: 'teacher.home.title' });
	});
});

describe('lessonClassOf', () => {
	beforeEach(() => {
		store.main = null;
	});

	it('is undefined until the route\'s lesson is loaded, never a wrong "no class"', () => {
		expect(lessonClassOf('a')).toBeUndefined();
		store.main = lesson('A', 'planA');
		expect(lessonClassOf('B')).toBeUndefined();
	});

	it("is the lesson's class, trimmed; blank for a lesson with no class and for an old lesson", () => {
		store.main = {
			statementId: 'B',
			statement: 'x',
			statementSettings: { classLesson: { planId: 'p', gameId: 'g', className: ' ט׳2 ' } },
		} as unknown as Statement;
		expect(lessonClassOf('B')).toBe('ט׳2');
		store.main = lesson('B', 'planB');
		expect(lessonClassOf('B')).toBe('');
		store.main = lesson('old');
		expect(lessonClassOf('old')).toBe('');
	});
});
