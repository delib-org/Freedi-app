import { describe, expect, it } from 'vitest';
import type { ClassPlan } from '@freedi/shared-types';
import type { ClassLessonEntry } from '../joinSubscriptions';
import { FILTER_NO_CLASS } from '../planTree';
import {
	RECENT_MAX,
	classGroups,
	classScreenOf,
	currentLessons,
	hasRealClass,
	homeGames,
	isCurrent,
	isRunning,
	lessonWhatOf,
	lessonsWithClass,
	listedLessons,
	recentLessons,
	whenOf,
} from '../teacherHomeLists';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 16, 12, 0, 0).getTime();

function lesson(id: string, over: Partial<ClassLessonEntry> = {}): ClassLessonEntry {
	return {
		id,
		title: `game ${id}`,
		openedInClass: NOW,
		status: 'ended',
		stepIndex: 8,
		stepCount: 9,
		createdAt: NOW,
		link: {
			planId: 'p1',
			gameId: 'g1',
			classId: 'c1',
			className: 'ט׳2',
			lessonName: '',
			extraTitle: null,
			legacy: false,
		},
		...over,
	};
}

const plan = (planId: string, removedAt?: number): ClassPlan =>
	({ planId, title: planId, ownerUid: 'u', createdAt: 1, lastUpdate: 1, removedAt }) as ClassPlan;

describe('isRunning', () => {
	it('is true past step 1, paused, or open; false when not started or ended', () => {
		expect(isRunning({ status: 'live', stepIndex: 3 })).toBe(true);
		expect(isRunning({ status: 'paused', stepIndex: 0 })).toBe(true);
		expect(isRunning({ status: 'open', stepIndex: 8 })).toBe(true);
		expect(isRunning({ status: 'live', stepIndex: 0 })).toBe(false);
		expect(isRunning({ status: 'ended', stepIndex: 8 })).toBe(false);
	});
});

describe('listedLessons', () => {
	it('leaves out archived lessons and the lessons of an archived plan', () => {
		const entries = [
			lesson('a'),
			lesson('b', { removedAt: 5 }),
			lesson('c', { link: { ...lesson('c').link, planId: 'gone' } }),
		];
		const listed = listedLessons(entries, [plan('p1'), plan('gone', 9)]);

		expect(listed.map((l) => l.id)).toEqual(['a']);
	});

	it('keeps every lesson that is not over, even when its plan is archived', () => {
		const inGone = (id: string, over: Partial<ClassLessonEntry>): ClassLessonEntry =>
			lesson(id, { ...over, link: { ...lesson(id).link, planId: 'gone' } });
		const entries = [
			inGone('live', { status: 'live', stepIndex: 3 }),
			inGone('paused', { status: 'paused', stepIndex: 2 }),
			inGone('open', { status: 'open' }),
			inGone('entry', { status: 'live', stepIndex: 0 }),
			inGone('ended', { status: 'ended' }),
		];
		const listed = listedLessons(entries, [plan('gone', 9)]);

		expect(listed.map((l) => l.id)).toEqual(['live', 'paused', 'open', 'entry']);
		expect(classGroups(listed)[0]?.count).toBe(4);
	});
});

describe('classScreenOf', () => {
	const mine = [{ classId: 'c1', name: 'ט׳2' }];

	it('a class of hers: its name and "+ lesson"', () => {
		expect(classScreenOf('c1', [], mine)).toEqual({ name: 'ט׳2', canStart: true, notFound: false });
	});

	it('an unknown id with no lessons is "not found", without "+ lesson"', () => {
		expect(classScreenOf('nope', [], mine)).toEqual({ name: '', canStart: false, notFound: true });
		expect(classScreenOf('nope', [], 'error')).toMatchObject({ canStart: false, notFound: true });
		expect(classScreenOf('nope', [], 'loading')).toMatchObject({ notFound: false });
	});

	it('a class she left keeps listing its lessons, under their recorded name, without "+ lesson"', () => {
		const left = [lesson('a', { link: { ...lesson('a').link, classId: 'old', className: 'ז׳9' } })];
		expect(classScreenOf('old', left, mine)).toEqual({
			name: 'ז׳9',
			canStart: false,
			notFound: false,
		});
	});

	it('a class of her own exists through its lessons: named after them, with "+ lesson"', () => {
		const own = [lesson('a', { link: { ...lesson('a').link, classId: null, className: 'ט3' } })];

		expect(classScreenOf('own:ט3', own, [])).toEqual({
			name: 'ט3',
			canStart: true,
			notFound: false,
		});
		expect(classScreenOf('own:ט3', [], [])).toMatchObject({ canStart: false, notFound: true });
	});

	it('"no class" can always start', () => {
		expect(classScreenOf(FILTER_NO_CLASS, [], 'error').canStart).toBe(true);
	});
});

describe('isCurrent', () => {
	it('a running lesson is current however old it is', () => {
		const old = NOW - 30 * DAY;

		expect(isCurrent({ status: 'live', stepIndex: 2, openedInClass: old }, NOW)).toBe(true);
		expect(isCurrent({ status: 'paused', stepIndex: 0, openedInClass: old }, NOW)).toBe(true);
		expect(isCurrent({ status: 'open', stepIndex: 8, openedInClass: old }, NOW)).toBe(true);
	});

	it('a lesson not started yet is current only for the last 7 days', () => {
		expect(isCurrent({ status: 'live', stepIndex: 0, openedInClass: NOW - DAY }, NOW)).toBe(true);
		expect(isCurrent({ status: 'live', stepIndex: 0, openedInClass: NOW - 8 * DAY }, NOW)).toBe(
			false,
		);
	});

	it('an ended lesson is never current', () => {
		expect(isCurrent({ status: 'ended', stepIndex: 8, openedInClass: NOW }, NOW)).toBe(false);
	});
});

const mixedLessons = (): ClassLessonEntry[] => [
	lesson('old-ended', { openedInClass: NOW - 10 * DAY }),
	lesson('old-paused', { openedInClass: NOW - 20 * DAY, status: 'paused', stepIndex: 4 }),
	lesson('yesterday', { openedInClass: NOW - DAY }),
	lesson('new', { openedInClass: NOW - 60_000, status: 'live', stepIndex: 0 }),
	lesson('old-new', { openedInClass: NOW - 9 * DAY, status: 'live', stepIndex: 0 }),
	lesson('today', { openedInClass: NOW - 120_000 }),
	lesson('live', { openedInClass: NOW - 2 * DAY, status: 'live', stepIndex: 2 }),
];

describe('currentLessons', () => {
	it('lists running lessons first, then the ones not started, each newest first', () => {
		expect(currentLessons(mixedLessons(), NOW).map((l) => l.id)).toEqual([
			'live',
			'old-paused',
			'new',
		]);
	});

	it('cuts none', () => {
		const entries = Array.from({ length: RECENT_MAX + 3 }, (_, i) =>
			lesson(`l${i}`, { openedInClass: NOW - i, status: 'paused' }),
		);

		expect(currentLessons(entries, NOW)).toHaveLength(RECENT_MAX + 3);
	});
});

describe('recentLessons', () => {
	it('keeps the last 7 days without the current lessons, newest first', () => {
		expect(recentLessons(mixedLessons(), NOW).map((l) => l.id)).toEqual(['today', 'yesterday']);
	});

	it('shows at most RECENT_MAX', () => {
		const entries = Array.from({ length: RECENT_MAX + 3 }, (_, i) =>
			lesson(`l${i}`, { openedInClass: NOW - i }),
		);

		expect(recentLessons(entries, NOW)).toHaveLength(RECENT_MAX);
	});
});

describe('hasRealClass', () => {
	it('is false with no lessons, or when every lesson was held with no class', () => {
		const link = lesson('x').link;
		const none = lesson('a', { link: { ...link, classId: null, className: '' } });

		expect(hasRealClass(classGroups([]))).toBe(false);
		expect(hasRealClass(classGroups([none]))).toBe(false);
		expect(hasRealClass(classGroups([none, lesson('b')]))).toBe(true);
	});
});

describe('classGroups', () => {
	it('groups by class with a count and the newest name; "no class" goes last', () => {
		const link = lesson('x').link;
		const entries = [
			lesson('a', { createdAt: NOW - 3 * DAY, link: { ...link, className: 'ט2 (old name)' } }),
			lesson('b', { createdAt: NOW - DAY }),
			lesson('c', { createdAt: NOW, link: { ...link, classId: null, className: '' } }),
			lesson('d', {
				createdAt: NOW - 2 * DAY,
				link: { ...link, classId: 'c2', className: 'ח׳1' },
			}),
		];

		expect(classGroups(entries)).toEqual([
			{ id: 'c1', name: 'ט׳2', count: 2, lastAt: NOW - DAY },
			{ id: 'c2', name: 'ח׳1', count: 1, lastAt: NOW - 2 * DAY },
			{ id: FILTER_NO_CLASS, name: '', count: 1, lastAt: NOW },
		]);
	});
});

describe('lessonsWithClass', () => {
	it('lists one class, newest first; the no-class id finds lessons with no class', () => {
		const link = lesson('x').link;
		const entries = [
			lesson('a', { createdAt: 1 }),
			lesson('b', { createdAt: 3 }),
			lesson('n', { link: { ...link, classId: null, className: '' } }),
		];

		expect(lessonsWithClass(entries, 'c1').map((l) => l.id)).toEqual(['b', 'a']);
		expect(lessonsWithClass(entries, FILTER_NO_CLASS).map((l) => l.id)).toEqual(['n']);
	});
});

describe('whenOf', () => {
	it('says today, yesterday, or gives the date, by calendar day', () => {
		const lateYesterday = new Date(2026, 11, 15, 23, 50).getTime();
		const earlyToday = new Date(2026, 11, 16, 0, 5).getTime();

		expect(whenOf(earlyToday, NOW)).toEqual({ kind: 'today' });
		expect(whenOf(lateYesterday, NOW)).toEqual({ kind: 'yesterday' });
		expect(whenOf(NOW - 3 * DAY, NOW)).toEqual({ kind: 'date', ms: NOW - 3 * DAY });
	});
});

describe('lessonWhatOf', () => {
	const link = lesson('x').link;

	it('shows the game when the name is only the suggested "<game> with <class>"', () => {
		expect(lessonWhatOf({ title: 'לדווח?', link: { ...link, lessonName: 'לדווח? עם ט׳2' } })).toBe(
			'לדווח?',
		);
		expect(
			lessonWhatOf({ title: 'Quiet?', link: { ...link, className: '', lessonName: 'Quiet?' } }),
		).toBe('Quiet?');
	});

	it('keeps a name the teacher wrote, and the game when there is no name', () => {
		expect(lessonWhatOf({ title: 'לדווח?', link: { ...link, lessonName: 'שיעור חזרה' } })).toBe(
			'שיעור חזרה',
		);
		expect(lessonWhatOf({ title: 'לדווח?', link: { ...link, lessonName: '' } })).toBe('לדווח?');
	});
});

describe('a class of her own (a name with no class id)', () => {
	const own = (id: string, className: string, createdAt: number): ClassLessonEntry =>
		lesson(id, { createdAt, link: { ...lesson(id).link, classId: null, className } });

	it('groups lessons whose names differ only by geresh, quotes, spaces or case', () => {
		const groups = classGroups([
			own('a', 'ט3', NOW - DAY),
			own('b', "ט'3 ", NOW),
			own('c', '', NOW),
		]);

		expect(groups.map((g) => [g.id, g.name, g.count])).toEqual([
			['own:ט3', "ט'3", 2],
			[FILTER_NO_CLASS, '', 1],
		]);
		expect(hasRealClass(groups)).toBe(true);
	});

	it('lists its lessons on its screen', () => {
		const entries = [own('a', 'ט3', NOW - DAY), own('b', 'ט׳3', NOW), own('c', 'ח1', NOW)];

		expect(lessonsWithClass(entries, 'own:ט3').map((l) => l.id)).toEqual(['b', 'a']);
	});
});

describe('lessonWhatOf with a composed name', () => {
	const composed = (extraTitle: string): ClassLessonEntry =>
		lesson('a', {
			title: 'בריונות',
			link: { ...lesson('a').link, lessonName: 'בריונות - ט׳2 - x', extraTitle },
		});

	it('shows the game, then the extra title: never the class a second time', () => {
		expect(lessonWhatOf(composed(''))).toBe('בריונות');
		expect(lessonWhatOf(composed('שיעור 2'))).toBe('בריונות · שיעור 2');
	});
});

describe('homeGames', () => {
	const running = lesson('running', { status: 'live', stepIndex: 3 });
	const waiting = lesson('waiting', { status: 'live', stepIndex: 0 });
	const old = lesson('old', { openedInClass: NOW - 60 * DAY, createdAt: NOW - 60 * DAY });
	const ended = lesson('ended');
	const all = [old, ended, waiting, running];

	it('puts the game that is being played on the banner, and never twice', () => {
		const games = homeGames(all, NOW, false);

		expect(games.banner?.id).toBe('running');
		expect(games.cards.map((l) => l.id)).toEqual(['waiting', 'ended']);
		expect(games.total).toBe(4);
	});

	it('has no banner while no game has begun', () => {
		expect(homeGames([waiting, ended], NOW, false).banner).toBeNull();
	});

	it('adds the older games when all are asked for', () => {
		expect(homeGames(all, NOW, true).cards.map((l) => l.id)).toEqual(['waiting', 'ended', 'old']);
	});
});
