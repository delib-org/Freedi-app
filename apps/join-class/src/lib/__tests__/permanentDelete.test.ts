import { describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
	classDeleteRemoved: vi.fn(() => Promise.resolve({ deleted: true })),
}));
vi.mock('../classroom/api', () => api);

import type { ClassLessonEntry } from '../joinSubscriptions';
import { deleteForGood, deleteRefusalOf, lessonsLeftOf } from '../permanentDelete';

const lesson = (id: string, planId: string, gameId: string): ClassLessonEntry =>
	({ id, link: { planId, gameId } }) as ClassLessonEntry;

describe('deleteForGood', () => {
	it('sends the kind and ids the server needs', async () => {
		await deleteForGood({ kind: 'plan', planId: 'p1' });
		await deleteForGood({ kind: 'game', planId: 'p1', gameId: 'g1' });
		await deleteForGood({ kind: 'lesson', mainId: 'l1' });
		expect(api.classDeleteRemoved.mock.calls).toEqual([
			[{ kind: 'plan', planId: 'p1', force: true }],
			[{ kind: 'game', planId: 'p1', gameId: 'g1' }],
			[{ kind: 'lesson', mainId: 'l1', force: true }],
		]);
	});
});

describe('lessonsLeftOf', () => {
	const entries = [lesson('a', 'p1', 'g1'), lesson('b', 'p1', 'g2'), lesson('c', 'p2', 'g9')];

	it('counts the lessons of a plan and of a game, and none for a lesson', () => {
		expect(lessonsLeftOf({ kind: 'plan', planId: 'p1' }, entries)).toBe(2);
		expect(lessonsLeftOf({ kind: 'plan', planId: 'p3' }, entries)).toBe(0);
		expect(lessonsLeftOf({ kind: 'game', planId: 'p1', gameId: 'g2' }, entries)).toBe(1);
		expect(lessonsLeftOf({ kind: 'lesson', mainId: 'a' }, entries)).toBe(0);
	});
});

describe('deleteRefusalOf', () => {
	it('reads the reasons the server means, and nothing else', () => {
		expect(deleteRefusalOf({ details: { reason: 'has-lessons' } })).toBe('has-lessons');
		expect(deleteRefusalOf({ details: { reason: 'lesson-running' } })).toBe('lesson-running');
		expect(deleteRefusalOf({ details: { reason: 'not-removed' } })).toBe('not-removed');
		expect(deleteRefusalOf({ details: { reason: 'turn-claimed' } })).toBeNull();
		expect(deleteRefusalOf({ details: { reason: 'not-deletable' } })).toBe('not-deletable');
		expect(deleteRefusalOf({ details: { reason: 'others-lessons' } })).toBe('others-lessons');
		expect(deleteRefusalOf({ code: 'functions/permission-denied' })).toBe('denied');
		expect(deleteRefusalOf({ code: 'permission-denied' })).toBe('denied');
		expect(deleteRefusalOf(new Error('boom'))).toBeNull();
	});
});
