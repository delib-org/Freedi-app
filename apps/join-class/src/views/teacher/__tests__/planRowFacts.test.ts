import { describe, expect, it, vi } from 'vitest';
import type { ClassGame } from '@freedi/shared-types';
import { emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';
import { goKeyOf } from '../LessonRow';
import { planFactsOf, playableGameIdOf } from '../planRowFacts';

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

describe('a plan card that offers "משחק עם כיתה" (Trello 40exOw54)', () => {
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

	it('offers the game of a ready needs plan', () => {
		expect(playableGameIdOf('משחק', [game(readyNeeds())])).toBe('g');
	});

	it('offers nothing while a needs plan still lacks something', () => {
		expect(playableGameIdOf('משחק', [game(needsSnapshot())])).toBeNull();
	});

	it("offers today's game once its question to solve is written", () => {
		const blank = { ...challenge, text: '  ' };

		expect(playableGameIdOf('משחק', [game({ ...emptySnapshot(), questions: [challenge] })])).toBe(
			'g',
		);
		expect(playableGameIdOf('משחק', [game({ ...emptySnapshot(), questions: [blank] })])).toBeNull();
		expect(playableGameIdOf('משחק', [game(emptySnapshot())])).toBeNull();
	});

	it('offers nothing with several games, an archived one, or none read yet', () => {
		const second = { ...game(readyNeeds()), gameId: 'g2' };

		expect(playableGameIdOf('משחק', [game(readyNeeds()), second])).toBeNull();
		expect(playableGameIdOf('משחק', [game(readyNeeds(), 5)])).toBeNull();
		expect(playableGameIdOf('משחק', undefined)).toBeNull();
	});
});
