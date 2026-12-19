// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';

const pauseLesson = vi.fn((_id: string) => Promise.resolve());
const resumeLesson = vi.fn((_id: string) => Promise.resolve());
const restartLesson = vi.fn((_id: string) => Promise.resolve());
const applyRemoval = vi.fn((_target: unknown, _archived: boolean) => Promise.resolve());

vi.mock('@/lib/i18n', () => ({
	t: (key: string): string => key,
	getLang: () => 'he',
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/removal', () => ({
	applyRemoval: (target: unknown, archived: boolean) => applyRemoval(target, archived),
}));
vi.mock('@/lib/lessonRowActions', async (original) => ({
	...(await original<typeof import('@/lib/lessonRowActions')>()),
	pauseLesson: (id: string) => pauseLesson(id),
	resumeLesson: (id: string) => resumeLesson(id),
	restartLesson: (id: string) => restartLesson(id),
}));
const deleteForGood = vi.fn((_target: unknown) => Promise.resolve());
vi.mock('@/lib/user', () => ({ getUserState: () => ({ user: { uid: 'teacher-1' } }) }));
vi.mock('@/lib/permanentDelete', async (original) => ({
	...(await original<typeof import('@/lib/permanentDelete')>()),
	deleteForGood: (target: unknown) => deleteForGood(target),
}));
vi.mock('@/lib/firebase', () => ({ db: {}, doc: vi.fn(), getDoc: vi.fn() }));
vi.mock('@/lib/classroom/api', () => ({ classSetLessonStatus: vi.fn() }));
vi.mock('@/lib/store', () => ({ setMainStatementSetting: vi.fn(), setPowerFollowMe: vi.fn() }));

import { renderLessonRow } from '../LessonRow';
import { ConfirmDialog } from '../ConfirmDialog';
import { resetLessonActions } from '../LessonActions';
import { resetDeleteState, withoutDeleted } from '../DeleteControl';
import { resetArchiveState } from '../ArchiveControl';
import { lessonExtraOf } from '@/lib/teacherHomeLists';

const NOW = Date.now();

function lesson(over: Partial<ClassLessonEntry> = {}): ClassLessonEntry {
	return {
		id: 'l1',
		title: 'בריונות',
		openedInClass: NOW,
		status: 'live',
		stepIndex: 0,
		stepCount: 9,
		createdAt: NOW,
		link: {
			planId: 'p1',
			gameId: 'g1',
			classId: null,
			className: 'ט3',
			lessonName: 'בריונות - ט3',
			extraTitle: '',
			legacy: false,
		},
		...over,
	};
}

let root: HTMLElement;
let entry: ClassLessonEntry;

function mount(next: ClassLessonEntry, withoutWhat = false): void {
	entry = next;
	m.mount(root, {
		view: () => [m('ul', renderLessonRow(entry, { withoutWhat })), m(ConfirmDialog)],
	});
}

const actions = (): string[] =>
	[...root.querySelectorAll<HTMLElement>('.lesson-actions__item')].map(
		(el) => el.dataset.action ?? '',
	);
const press = (action: string): void =>
	root.querySelector<HTMLElement>(`.lesson-actions__item[data-action="${action}"]`)?.click();
const settle = async (): Promise<void> => {
	await new Promise((r) => setTimeout(r, 0));
	m.redraw.sync();
};

beforeEach(() => {
	vi.clearAllMocks();
	resetLessonActions();
	resetArchiveState();
	resetDeleteState();
	HTMLDialogElement.prototype.showModal = function showModal(): void {
		this.setAttribute('open', '');
	};
	HTMLDialogElement.prototype.close = function close(): void {
		this.removeAttribute('open');
	};
	root = document.createElement('div');
	document.body.appendChild(root);
});

afterEach(() => {
	m.mount(root, null);
	root.remove();
});

describe('the actions of a lesson row', () => {
	it('offers only what the state allows', () => {
		mount(lesson());
		expect(actions()).toEqual(['pause', 'archive']);
		mount(lesson({ stepIndex: 3 }));
		expect(actions()).toEqual(['pause', 'restart']);
		mount(lesson({ status: 'paused', stepIndex: 3 }));
		expect(actions()).toEqual(['resume', 'restart']);
		mount(lesson({ status: 'ended', stepIndex: 8 }));
		expect(actions()).toEqual(['restart', 'archive']);
	});

	it('offers delete last, in every state, only to who made the lesson', () => {
		mount(lesson({ creatorId: 'teacher-1', status: 'paused', stepIndex: 3 }));
		expect(actions()).toEqual(['resume', 'restart', 'delete']);
		mount(lesson({ creatorId: 'teacher-1', status: 'ended', stepIndex: 8 }));
		expect(actions()).toEqual(['restart', 'archive', 'delete']);
		mount(lesson({ creatorId: 'someone', status: 'paused', stepIndex: 3 }));
		expect(actions()).toEqual(['resume', 'restart']);
	});

	it('delete asks first, warns that the game is not over, then deletes and leaves the lists', async () => {
		const running = lesson({ creatorId: 'teacher-1', stepIndex: 3 });
		mount(running);
		press('delete');
		m.redraw.sync();
		const dialog = root.querySelector('dialog[open]');
		expect(dialog?.textContent).toContain('teacher.delete.running');
		expect(dialog?.textContent).toContain('teacher.delete.irreversible');
		expect(deleteForGood).not.toHaveBeenCalled();
		root.querySelector<HTMLElement>('.confirm-dialog__yes')?.click();
		await settle();
		expect(deleteForGood).toHaveBeenCalledWith({ kind: 'lesson', mainId: 'l1' });
		expect(withoutDeleted([], [running, lesson({ id: 'l2' })]).lessons.map((l) => l.id)).toEqual([
			'l2',
		]);
	});

	it('a delete that failed says so on the row and can be tried again', async () => {
		deleteForGood.mockRejectedValueOnce(new Error('offline'));
		mount(lesson({ creatorId: 'teacher-1', stepIndex: 3 }));
		press('delete');
		m.redraw.sync();
		root.querySelector<HTMLElement>('.confirm-dialog__yes')?.click();
		await settle();
		const alert = root.querySelector('[role="alert"]');
		expect(alert?.textContent).toContain('console.failed');
		alert?.querySelector('button')?.click();
		await settle();
		expect(deleteForGood).toHaveBeenCalledTimes(2);
	});

	it('every action has a spoken name and a popup name', () => {
		mount(lesson({ stepIndex: 3 }));
		for (const el of root.querySelectorAll<HTMLElement>('.lesson-actions__item')) {
			expect(el.getAttribute('aria-label')).toBeTruthy();
			expect(el.dataset.tip).toBeTruthy();
		}
	});

	it('pause acts at once', async () => {
		mount(lesson({ stepIndex: 3 }));
		press('pause');
		await settle();
		expect(pauseLesson).toHaveBeenCalledWith('l1');
		expect(root.querySelector('dialog[open]')).toBeNull();
	});

	it('resume acts at once', async () => {
		mount(lesson({ status: 'paused', stepIndex: 3 }));
		press('resume');
		await settle();
		expect(resumeLesson).toHaveBeenCalledWith('l1');
	});

	it('start again asks first, and cancel changes nothing', async () => {
		mount(lesson({ stepIndex: 3 }));
		press('restart');
		m.redraw.sync();
		expect(root.querySelector('dialog[open]')).not.toBeNull();
		expect(restartLesson).not.toHaveBeenCalled();
		root.querySelector<HTMLElement>('.confirm-dialog__cancel')?.click();
		await settle();
		expect(restartLesson).not.toHaveBeenCalled();
	});

	it('start again runs after the confirm', async () => {
		mount(lesson({ stepIndex: 3 }));
		press('restart');
		m.redraw.sync();
		root.querySelector<HTMLElement>('.confirm-dialog__yes')?.click();
		await settle();
		expect(restartLesson).toHaveBeenCalledWith('l1');
	});

	it('archive asks first, then leaves the done line with the undo', async () => {
		mount(lesson());
		press('archive');
		m.redraw.sync();
		expect(applyRemoval).not.toHaveBeenCalled();
		root.querySelector<HTMLElement>('.confirm-dialog__yes')?.click();
		await settle();
		expect(applyRemoval).toHaveBeenCalledWith({ kind: 'lesson', mainId: 'l1' }, true);
		expect(root.querySelector('[data-action="restore"]')).not.toBeNull();
	});

	it('after "start again" changes the row\'s buttons, focus stays on the row', async () => {
		mount(lesson({ stepIndex: 3 }));
		const restart = root.querySelector<HTMLElement>('.lesson-actions__item[data-action="restart"]');
		restart?.focus();
		press('restart');
		m.redraw.sync();
		root.querySelector<HTMLElement>('.confirm-dialog__yes')?.click();
		await settle();
		// the snapshot arrives: the game is back at step 1, so "start again" and "pause" are gone
		restart?.blur();
		entry = lesson();
		m.redraw.sync();
		expect(root.querySelector('.lesson-actions__item[data-action="restart"]')).toBeNull();
		expect(root.querySelector('li')?.contains(document.activeElement)).toBe(true);
	});

	it('after pause, focus is on a control of the same row once resume replaces it', async () => {
		mount(lesson({ stepIndex: 3 }));
		const pause = root.querySelector<HTMLElement>('.lesson-actions__item[data-action="pause"]');
		pause?.focus();
		press('pause');
		await settle();
		pause?.blur();
		entry = lesson({ status: 'paused', stepIndex: 3 });
		m.redraw.sync();
		expect(root.querySelector('li')?.contains(document.activeElement)).toBe(true);
	});

	it('does not pull focus back once she moved elsewhere', async () => {
		const other = document.createElement('button');
		document.body.appendChild(other);
		mount(lesson({ stepIndex: 3 }));
		press('pause');
		await settle();
		other.focus();
		entry = lesson({ status: 'paused', stepIndex: 3 });
		m.redraw.sync();
		expect(document.activeElement).toBe(other);
		other.remove();
	});

	it('after archive, focus is on the done line\'s "restore"', async () => {
		mount(lesson());
		press('archive');
		m.redraw.sync();
		root.querySelector<HTMLElement>('.confirm-dialog__yes')?.click();
		await settle();
		expect((document.activeElement as HTMLElement | null)?.dataset.action).toBe('restore');
	});

	it('a failed action says so under the row and can be tried again', async () => {
		pauseLesson.mockRejectedValueOnce(new Error('offline'));
		mount(lesson({ stepIndex: 3 }));
		press('pause');
		await settle();
		const failure = root.querySelector('.teacher-home__error');
		expect(failure?.getAttribute('role')).toBe('alert');
		failure?.querySelector<HTMLElement>('button')?.click();
		await settle();
		expect(pauseLesson).toHaveBeenCalledTimes(2);
		expect(root.querySelector('.teacher-home__error')).toBeNull();
	});

	it('the folded menu opens and closes on its button, and on Escape', () => {
		mount(lesson({ stepIndex: 3 }));
		const toggle = root.querySelector<HTMLElement>('.lesson-actions__toggle');
		toggle?.click();
		m.redraw.sync();
		expect(toggle?.getAttribute('aria-expanded')).toBe('true');
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(toggle?.getAttribute('aria-expanded')).toBe('false');
		toggle?.click();
		m.redraw.sync();
		toggle?.click();
		m.redraw.sync();
		expect(toggle?.getAttribute('aria-expanded')).toBe('false');
	});
});

describe('a row on the plan page', () => {
	it('does not repeat the plan or the game', () => {
		mount(lesson(), true);
		expect(root.querySelector('.lesson-row__what')).toBeNull();
		expect(root.querySelector('.lesson-row__class')?.textContent).toBe('ט3');
	});

	it('keeps the extra title the teacher typed', () => {
		const base = lesson();
		mount(lesson({ link: { ...base.link, extraTitle: 'שיעור 2' } }), true);
		expect(root.querySelector('.lesson-row__what')?.textContent).toBe('שיעור 2');
	});

	it('elsewhere the game is still named', () => {
		mount(lesson());
		expect(root.querySelector('.lesson-row__what')?.textContent).toBe('בריונות');
	});
});

describe('lessonExtraOf', () => {
	const base = lesson();

	it('is the extra title of a composed name', () => {
		expect(lessonExtraOf({ ...base, link: { ...base.link, extraTitle: ' סבב ב ' } })).toBe('סבב ב');
		expect(lessonExtraOf(base)).toBe('');
	});

	it('keeps an older free name, and drops the suggested one', () => {
		const old = { ...base.link, extraTitle: null };
		expect(lessonExtraOf({ ...base, link: { ...old, lessonName: 'מפגש הורים' } })).toBe(
			'מפגש הורים',
		);
		expect(lessonExtraOf({ ...base, link: { ...old, lessonName: 'בריונות עם ט3' } })).toBe('');
	});
});
