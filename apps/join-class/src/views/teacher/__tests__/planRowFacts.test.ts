import { describe, expect, it, vi } from 'vitest';
import type { ClassGame } from '@freedi/shared-types';
import { emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';
import { goKeyOf } from '../LessonRow';
import { isPlayable, planFactsOf } from '../planRowFacts';
import { firstActivity } from '../startActivities';

vi.mock('@/lib/firebase', () => ({}));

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

describe('a plan card that offers "מתחילים משחק" (Trello 40exOw54)', () => {
	const challenge = { key: 'q', text: 'איך נחלק את המגרש?', order: 0, classRole: 'challenge' };
	const readyNeeds = (): ClassGame['snapshot'] => {
		const base = needsSnapshot();

		return {
			...base,
			questions: [challenge],
			introVideos: [{ id: 'v', title: '', url: 'https://youtu.be/abc' }],
			sideClaims: { a: 'כדורגל', b: 'משחקי קופסה' },
			settings: { ...base.settings, sideQuestion: 'מה אתם מעדיפים?' },
		};
	};

	it('offers a ready needs plan, and not one that still lacks something', () => {
		expect(isPlayable('משחק', [game(readyNeeds())])).toBe(true);
		expect(isPlayable('משחק', [game(needsSnapshot())])).toBe(false);
	});

	it("offers today's game once its question to solve is written", () => {
		const blank = { ...challenge, text: '  ' };

		expect(isPlayable('משחק', [game({ ...emptySnapshot(), questions: [challenge] })])).toBe(true);
		expect(isPlayable('משחק', [game({ ...emptySnapshot(), questions: [blank] })])).toBe(false);
		expect(isPlayable('משחק', [game(emptySnapshot())])).toBe(false);
	});

	it('offers a plan with several activities when one of them is ready', () => {
		const second = { ...game(needsSnapshot()), gameId: 'g2' };

		expect(isPlayable('משחק', [second, game(readyNeeds())])).toBe(true);
	});

	it('does not offer an archived activity, and does not say before they are read', () => {
		expect(isPlayable('משחק', [game(readyNeeds(), 5)])).toBe(false);
		expect(isPlayable('משחק', undefined)).toBeNull();
	});

	it('opens on the activity asked for, else on the first that is ready', () => {
		const unready = { ...game(needsSnapshot()), gameId: 'g1' };
		const ready = { ...game(readyNeeds()), gameId: 'g2' };

		expect(firstActivity('משחק', [unready, ready])?.gameId).toBe('g2');
		expect(firstActivity('משחק', [unready, ready], 'g1')?.gameId).toBe('g1');
		expect(firstActivity('משחק', [unready], 'gone')?.gameId).toBe('g1');
		expect(firstActivity('משחק', [])).toBeNull();
	});
});
