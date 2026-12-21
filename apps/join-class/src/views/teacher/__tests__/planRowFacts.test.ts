import { describe, expect, it } from 'vitest';
import type { ClassGame } from '@freedi/shared-types';
import { emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';
import { goKeyOf } from '../LessonRow';
import { planFactsOf } from '../planRowFacts';

const game = (snapshot: ClassGame['snapshot'], removedAt?: number): ClassGame => ({
	gameId: 'g',
	planId: 'p',
	ownerUid: 'u',
	title: 'משחק',
	order: 0,
	snapshot,
	createdAt: 1,
	lastUpdate: 1,
	...(removedAt ? { removedAt } : {}),
});

describe('what a plan row says', () => {
	it('is nothing until the games are read', () => {
		expect(planFactsOf('משחק', undefined)).toBeNull();
		expect(planFactsOf('משחק', [])).toBeNull();
	});

	it('gives a needs game its state and its time', () => {
		const facts = planFactsOf('משחק', [game(needsSnapshot())]);

		expect(facts?.kind).toBe('needs');
		expect(facts?.state?.ready).toBe(false);
		expect(facts?.totalSeconds).toBeGreaterThan(0);
	});

	it("gives today's game its kind and nothing else", () => {
		expect(planFactsOf('משחק', [game(emptySnapshot())])).toEqual({
			kind: 'classic',
			gameId: 'g',
			gameCount: 1,
			state: null,
			totalSeconds: null,
		});
	});

	it('skips a game that was archived', () => {
		expect(planFactsOf('משחק', [game(needsSnapshot(), 5)])).toBeNull();
	});
});

describe('the main button of a game row', () => {
	it('says "לתוצאות" for a finished needs game', () => {
		expect(goKeyOf({ stepIndex: 8, status: 'ended', gameKind: 'needs' }, false)).toBe(
			'teacher.row.results',
		);
	});

	it('keeps "למשחק" for a finished game of today\'s kind', () => {
		expect(goKeyOf({ stepIndex: 8, status: 'ended' }, false)).toBe('teacher.row.open');
	});

	it('keeps "המשך למשחק" for a current game of any kind', () => {
		expect(goKeyOf({ stepIndex: 3, status: 'live', gameKind: 'needs' }, true)).toBe(
			'teacher.row.continue',
		);
		expect(goKeyOf({ stepIndex: 3, status: 'live' }, true)).toBe('teacher.row.continue');
	});

	it('says "פותחים את המשחק" for a game that waits to start', () => {
		expect(goKeyOf({ stepIndex: 0, status: 'live' }, true)).toBe('teacher.row.start');
	});

	it('says "למשחק" for a needs game that has not ended', () => {
		expect(goKeyOf({ stepIndex: 3, status: 'live', gameKind: 'needs' }, false)).toBe(
			'teacher.row.open',
		);
	});
});
