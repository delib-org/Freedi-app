// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassPlan } from '@freedi/shared-types';

vi.mock('@/lib/i18n', () => ({
	t: (key: string, params?: Record<string, unknown>): string =>
		params ? `${key}|${JSON.stringify(params)}` : key,
	getLang: () => 'he',
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
// the row's actions reach Firebase; no test here presses them
vi.mock('@/lib/firebase', () => ({ db: {}, doc: vi.fn(), getDoc: vi.fn() }));
vi.mock('@/lib/classroom/api', () => ({
	classSetLessonStatus: vi.fn(),
	classEnterTableTalk: vi.fn(),
}));
vi.mock('@/lib/store', () => ({ setMainStatementSetting: vi.fn(), setPowerFollowMe: vi.fn() }));
vi.mock('@/lib/classroom/api', () => ({}));
const session = vi.hoisted(() => ({ uid: 'teacher-1' }));
vi.mock('@/lib/user', () => ({ getUserState: () => ({ user: { uid: session.uid } }) }));
const removal = vi.hoisted(() => ({ applyRemoval: vi.fn(() => Promise.resolve()) }));
vi.mock('@/lib/removal', () => removal);
const permanent = vi.hoisted(() => ({ deleteForGood: vi.fn() }));
vi.mock('@/lib/permanentDelete', async (importActual) => ({
	...(await importActual<typeof import('@/lib/permanentDelete')>()),
	deleteForGood: permanent.deleteForGood,
}));

import { ConfirmDialog } from '../ConfirmDialog';
import { renderArchiveAnnouncer, resetArchiveState } from '../ArchiveControl';
import { renderArchiveSection } from '../ArchiveSection';
import { resetDeleteState } from '../DeleteControl';
import { renderPlanArchive } from '../planRowArchive';
import { buildRemoved } from '@/lib/removedItems';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import type { PlanRow } from '@/lib/planTree';

const NOW = 100;

const plan = (planId: string, removedAt?: number): ClassPlan =>
	({
		planId,
		title: `plan ${planId}`,
		ownerUid: 'u',
		createdAt: 1,
		lastUpdate: 1,
		removedAt,
	}) as ClassPlan;

const lessonEntry = (id: string, over: Partial<ClassLessonEntry> = {}): ClassLessonEntry =>
	({
		id,
		title: `lesson ${id}`,
		status: 'ended',
		stepIndex: 3,
		stepCount: 9,
		createdAt: 1,
		removedAt: NOW,
		creatorId: 'teacher-1',
		link: {
			planId: 'p1',
			gameId: 'g1',
			classId: 'c',
			className: 'A',
			lessonName: 'Named',
			legacy: false,
		},
		...over,
	}) as ClassLessonEntry;

let root: HTMLElement;
let entries: ClassLessonEntry[];
let plans: ClassPlan[];

function view(): m.Children {
	return [
		renderArchiveSection(buildRemoved(entries, plans, new Map()), entries),
		renderArchiveAnnouncer(),
		m(ConfirmDialog),
	];
}

function redraw(): void {
	m.redraw.sync();
}

const settle = async (): Promise<void> => {
	await new Promise((r) => setTimeout(r, 0));
	redraw();
};

const click = (selector: string): void => {
	(root.querySelector(selector) as HTMLElement).click();
	redraw();
};

function openRemoved(): void {
	(root.querySelector('details') as HTMLDetailsElement).open = true;
}

beforeEach(() => {
	HTMLDialogElement.prototype.showModal = function showModal() {
		this.setAttribute('open', '');
	};
	HTMLDialogElement.prototype.close = function close() {
		this.removeAttribute('open');
		this.dispatchEvent(new Event('close'));
	};
	session.uid = 'teacher-1';
	resetArchiveState();
	resetDeleteState();
	permanent.deleteForGood.mockReset();
	removal.applyRemoval.mockClear();
	entries = [lessonEntry('l1')];
	plans = [plan('p1')];
	root = document.createElement('div');
	document.body.appendChild(root);
	m.mount(root, { view });
	redraw();
	openRemoved();
});

afterEach(() => {
	m.mount(root, null);
	root.remove();
});

describe('permanent delete in the archive', () => {
	it('a delete that did not finish keeps the row, hides Restore, says so, and Delete still works', () => {
		entries = [lessonEntry('l1', { deletingAt: 5 })];
		plans = [{ ...plan('p1', NOW), deletingAt: 5 } as ClassPlan];
		redraw();
		for (const sel of ['[data-archived-lesson="l1"]', '[data-archived-plan="p1"]']) {
			expect(root.querySelector(`${sel} [data-action="restore"]`)).toBeNull();
			expect(root.querySelector(sel)?.textContent).toContain('teacher.delete.unfinished');
		}
		expect(
			root.querySelector('[data-archived-lesson="l1"] [data-action="delete-for-good"]'),
		).not.toBeNull();
	});

	it('shows no delete to a co-teacher; an old lesson has one for who made it', () => {
		session.uid = 'co-teacher';
		redraw();
		expect(
			root.querySelector('[data-archived-lesson="l1"] [data-action="delete-for-good"]'),
		).toBeNull();
		expect(
			root.querySelector('[data-archived-lesson="l1"] [data-action="restore"]'),
		).not.toBeNull();
		session.uid = 'teacher-1';
		entries = [lessonEntry('l1', { link: { ...lessonEntry('x').link, legacy: true } })];
		redraw();
		expect(
			root.querySelector('[data-archived-lesson="l1"] [data-action="delete-for-good"]'),
		).not.toBeNull();
	});

	it('opens a dialog that names the item, says what goes and that it cannot be undone; Cancel has the focus', () => {
		click('[data-archived-lesson="l1"] [data-action="delete-for-good"]');
		const dialog = root.querySelector('dialog') as HTMLDialogElement;
		expect(dialog.hasAttribute('open')).toBe(true);
		expect(dialog.textContent).toContain('teacher.delete.title');
		expect(dialog.textContent).toContain('"name":"Named"');
		expect(dialog.textContent).toContain('teacher.delete.body_lesson');
		expect(dialog.textContent).toContain('teacher.delete.irreversible');
		expect(dialog.querySelector('.confirm-dialog__cancel')?.hasAttribute('autofocus')).toBe(true);
		expect(dialog.querySelector('.confirm-dialog__yes')?.hasAttribute('autofocus')).toBe(false);
		expect(permanent.deleteForGood).not.toHaveBeenCalled();
	});

	it('Cancel does nothing', () => {
		click('[data-archived-lesson="l1"] [data-action="delete-for-good"]');
		click('.confirm-dialog__cancel');
		expect(permanent.deleteForGood).not.toHaveBeenCalled();
		expect(root.querySelector('dialog')?.hasAttribute('open')).toBe(false);
		expect(root.querySelector('[data-archived-lesson="l1"]')).not.toBeNull();
	});

	it('confirming deletes that lesson, shows busy, then drops the row and announces it', async () => {
		let finish: () => void = () => undefined;
		permanent.deleteForGood.mockReturnValue(new Promise<void>((r) => (finish = r)));
		click('[data-archived-lesson="l1"] [data-action="delete-for-good"]');
		click('.confirm-dialog__yes');
		expect(permanent.deleteForGood).toHaveBeenCalledWith({ kind: 'lesson', mainId: 'l1' });
		await settle();
		const button = root.querySelector('[data-action="delete-for-good"]') as HTMLButtonElement;
		expect(button.disabled).toBe(true);
		expect(button.getAttribute('aria-busy')).toBe('true');
		expect(button.textContent).toBe('teacher.delete.busy');
		finish();
		await settle();
		expect(root.querySelector('[data-archived-lesson="l1"]')).toBeNull();
		expect(root.querySelector('[aria-live="polite"]')?.textContent).toContain(
			'teacher.delete.done',
		);
	});

	it('a failure says so with a retry that runs the delete again', async () => {
		permanent.deleteForGood.mockRejectedValueOnce(new Error('offline'));
		click('[data-archived-lesson="l1"] [data-action="delete-for-good"]');
		click('.confirm-dialog__yes');
		await settle();
		const alert = root.querySelector('[data-archived-lesson="l1"] [role="alert"]') as HTMLElement;
		expect(alert.textContent).toContain('console.failed');
		permanent.deleteForGood.mockResolvedValueOnce(undefined);
		(alert.querySelector('button') as HTMLButtonElement).click();
		await settle();
		expect(permanent.deleteForGood).toHaveBeenCalledTimes(2);
		expect(root.querySelector('[data-archived-lesson="l1"]')).toBeNull();
	});

	it('a refusal the server meant is explained, with no pointless retry', async () => {
		permanent.deleteForGood.mockRejectedValueOnce({ details: { reason: 'lesson-running' } });
		click('[data-archived-lesson="l1"] [data-action="delete-for-good"]');
		click('.confirm-dialog__yes');
		await settle();
		const alert = root.querySelector('[data-archived-lesson="l1"] [role="alert"]') as HTMLElement;
		expect(alert.textContent).toBe('teacher.delete.refused_running');
		expect(alert.querySelector('button')).toBeNull();
	});

	it('a plan with lessons can be deleted: the dialog says how many go with it', async () => {
		plans = [plan('p1', NOW)];
		entries = [lessonEntry('l1'), lessonEntry('l2', { removedAt: undefined })];
		permanent.deleteForGood.mockResolvedValue(undefined);
		redraw();
		click('[data-archived-plan="p1"] [data-action="delete-for-good"]');
		expect(root.querySelector('dialog')?.textContent).toContain(
			'teacher.delete.plan_lessons|{"n":2}',
		);
		click('.confirm-dialog__yes');
		await settle();
		expect(permanent.deleteForGood).toHaveBeenCalledWith({ kind: 'plan', planId: 'p1' });
	});

	it('a plan with no lessons left is deleted as a plan', async () => {
		plans = [plan('p1', NOW)];
		entries = [];
		permanent.deleteForGood.mockResolvedValue(undefined);
		redraw();
		click('[data-archived-plan="p1"] [data-action="delete-for-good"]');
		click('.confirm-dialog__yes');
		await settle();
		expect(permanent.deleteForGood).toHaveBeenCalledWith({ kind: 'plan', planId: 'p1' });
	});

	it('Restore stays beside delete and still works as before', () => {
		const row = root.querySelector('[data-archived-lesson="l1"]') as HTMLElement;
		expect(row.querySelector('[data-action="restore"]')).not.toBeNull();
		expect(row.querySelector('[data-action="delete-for-good"]')).not.toBeNull();
	});
});

describe('Archive on a plan card of the home', () => {
	const row = (doc: ClassPlan | null, lessons: ClassLessonEntry[] = []): PlanRow => ({
		planId: 'p1',
		title: 'Plan',
		doc,
		lessons,
		lastActivity: 1,
	});

	function draw(planRow: PlanRow): HTMLElement {
		m.mount(root, { view: () => renderPlanArchive(planRow) });
		redraw();

		return root;
	}

	it('deletes the plan from its card after one confirm, counting archived lessons too', async () => {
		permanent.deleteForGood.mockResolvedValue(undefined);
		const all = [lessonEntry('l1'), lessonEntry('l2', { removedAt: undefined })];
		m.mount(root, {
			view: () => [renderPlanArchive(row(plan('p1'), [all[1]]), all), m(ConfirmDialog)],
		});
		redraw();
		click('[data-action="delete-for-good"]');
		expect(permanent.deleteForGood).not.toHaveBeenCalled();
		expect(root.querySelector('dialog')?.textContent).toContain('"n":2');
		click('.confirm-dialog__yes');
		await settle();
		expect(permanent.deleteForGood).toHaveBeenCalledWith({ kind: 'plan', planId: 'p1' });
	});

	it('a card that stands for another teacher’s old lesson has no delete', () => {
		draw(row(null, [lessonEntry('p1', { removedAt: undefined, creatorId: 'someone' })]));
		expect(root.querySelector('[data-action="archive"]')).not.toBeNull();
		expect(root.querySelector('[data-action="delete-for-good"]')).toBeNull();
	});

	it('shows the archive button, named for the plan, and archives the plan', async () => {
		draw(row(plan('p1')));
		const button = root.querySelector('[data-action="archive"]') as HTMLButtonElement;
		expect(button.getAttribute('aria-label')).toContain('teacher.archive.action');
		expect(button.getAttribute('aria-label')).toContain('"name":"Plan"');
		button.click();
		await settle();
		expect(removal.applyRemoval).toHaveBeenCalledWith({ kind: 'plan', planId: 'p1' }, true);
		// the same done line, with the same Restore, as everywhere else
		expect(root.querySelector('[data-archived="plan:p1"] [data-action="restore"]')).not.toBeNull();
	});

	it('an old lesson that stands for a plan: archivable once ended; while running the button waits and says why', async () => {
		const ended = lessonEntry('p1', { removedAt: undefined, status: 'ended' });
		draw(row(null, [ended]));
		expect(root.querySelector('[data-action="archive"]')?.getAttribute('aria-disabled')).toBeNull();
		const running = lessonEntry('p1', { removedAt: undefined, status: 'live', stepIndex: 3 });
		draw(row(null, [running]));
		const waiting = root.querySelector('[data-action="archive"]') as HTMLButtonElement;
		expect(waiting.getAttribute('aria-disabled')).toBe('true');
		const reason = root.querySelector('.archive-control__reason') as HTMLElement;
		expect(reason.hidden).toBe(true);
		waiting.click();
		redraw();
		await settle();
		expect(removal.applyRemoval).not.toHaveBeenCalled();
		expect((root.querySelector('.archive-control__reason') as HTMLElement).hidden).toBe(false);
		expect(root.querySelector('.archive-control__reason')?.textContent).toBe(
			'teacher.archive.running',
		);
	});
});
