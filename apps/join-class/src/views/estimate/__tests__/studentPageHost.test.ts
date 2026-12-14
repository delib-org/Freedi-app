// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ImpactEstimate, ImpactEstimateSettings, Statement } from '@freedi/shared-types';

const world = vi.hoisted(() => ({
	uid: 'author' as string | null,
	gate: 'none' as string,
	status: 'running' as string,
	step: 'proposals' as string,
	settings: { enabled: true, packId: null, showToClassmates: false } as ImpactEstimateSettings,
	estimate: null as ImpactEstimate | null,
	loaded: true,
	options: [] as Statement[],
	stopOptions: vi.fn(),
}));

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/user', () => ({
	getUserState: () => ({ user: world.uid ? { uid: world.uid } : null }),
}));
vi.mock('@/lib/lesson', () => ({ lessonStepOf: () => ({ key: world.step }) }));
vi.mock('@/lib/lessonCore', () => ({ lessonStatusOfMain: () => world.status }));
vi.mock('@/views/student/StudentStage', () => ({ stageGateOf: () => world.gate }));
vi.mock('@/lib/classroom/classOptionsStore', () => ({
	subscribeClassOptions: (_id: string, onData: (options: Statement[]) => void) => {
		onData(world.options);

		return world.stopOptions;
	},
}));
vi.mock('@/lib/classroom/impactEstimateStore', () => ({
	estimateFor: () => world.estimate,
	estimateSettings: () => world.settings,
	studentEstimatesLoaded: () => world.loaded,
}));
vi.mock('../EstimatePage', () => ({
	EstimatePage: {
		view: ({ attrs }: m.Vnode<{ state: string; audience: string }>) =>
			m('main', {
				'data-testid': 'page',
				'data-state': attrs.state,
				'data-audience': attrs.audience,
			}),
	},
}));
vi.mock('../ModelPage', () => ({
	ModelPage: { view: () => m('main', { 'data-testid': 'model' }) },
}));

import { StudentPageHost } from '../StudentPageHost';
import type { StudentPage } from '@/lib/classroom/estimateRoutes';
import { PROPOSAL_TEXT, estimateOf } from '@/lib/classroom/__tests__/estimateFixtures';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';

const main = { statementId: 'm1' } as Statement;
const proposal = { statementId: 'p1', creatorId: 'author', statement: PROPOSAL_TEXT } as Statement;
const ESTIMATE: StudentPage = { kind: 'estimate', proposalId: 'p1' };

let mounted: Mounted | null = null;
let routeSet: ReturnType<typeof vi.spyOn>;

/** Mounts the host and lets the lazy page land. */
async function open(page: StudentPage = ESTIMATE): Promise<HTMLElement> {
	mounted = mountSmoke(() => m(StudentPageHost, { main, page }));
	await vi.dynamicImportSettled();
	await Promise.resolve();
	mounted.redraw();

	return mounted.root;
}

function close(): void {
	mounted?.unmount();
	mounted = null;
}

const stateOf = (root: HTMLElement): string | null =>
	root.querySelector('[data-testid="page"]')?.getAttribute('data-state') ?? null;

beforeEach(() => {
	Object.assign(world, {
		uid: 'author',
		gate: 'none',
		status: 'running',
		step: 'proposals',
		settings: { enabled: true, packId: null, showToClassmates: false },
		estimate: estimateOf(),
		loaded: true,
		options: [proposal],
	});
	world.stopOptions.mockClear();
	routeSet = vi.spyOn(m.route, 'set').mockImplementation(() => undefined);
});

afterEach(() => {
	mounted?.unmount();
	mounted = null;
	vi.restoreAllMocks();
});

describe('StudentPageHost: the guard of the student pages', () => {
	it('the author reads the page of their own estimate', async () => {
		const root = await open();

		expect(stateOf(root)).toBe('ready');
		expect(root.querySelector('[data-testid="page"]')?.getAttribute('data-audience')).toBe(
			'author',
		);
		expect(routeSet).not.toHaveBeenCalled();
	});

	it('a classmate with the class switch off is sent to the lesson, with no message', async () => {
		world.uid = 'other';
		const root = await open();

		expect(routeSet).toHaveBeenCalledTimes(1);
		expect(routeSet).toHaveBeenCalledWith('/m/m1', undefined, { replace: true });
		expect(root.querySelector('[data-testid="page"]')).toBeNull();
	});

	it('a classmate with the class switch on reads it, with the proposal shown', async () => {
		world.uid = 'other';
		world.settings = { enabled: true, packId: null, showToClassmates: true };
		const root = await open();

		expect(stateOf(root)).toBe('ready');
		expect(root.querySelector('[data-testid="page"]')?.getAttribute('data-audience')).toBe(
			'classmate',
		);
	});

	it('someone at the name gate, or in a paused or ended lesson, gets the lesson door', async () => {
		world.gate = 'name';
		await open();
		expect(routeSet).toHaveBeenCalledWith('/m/m1', undefined, { replace: true });
		mounted?.unmount();
		routeSet.mockClear();

		world.gate = 'none';
		world.status = 'ended';
		await open({ kind: 'model', packId: 'cost-of-living', cardId: 'vat' });
		expect(routeSet).toHaveBeenCalledWith('/m/m1', undefined, { replace: true });
	});

	it('an edited proposal, a failed estimate or the feature off says "no estimate right now"', async () => {
		world.options = [{ ...proposal, statement: 'מילים אחרות' } as Statement];
		expect(stateOf(await open())).toBe('gone');
		mounted?.unmount();

		world.options = [proposal];
		world.estimate = estimateOf({ status: 'failed' });
		expect(stateOf(await open())).toBe('gone');
		mounted?.unmount();

		world.settings = { enabled: false, packId: null, showToClassmates: true };
		expect(stateOf(await open())).toBe('gone');
		expect(routeSet).not.toHaveBeenCalled();
	});

	it('waits while the estimates have not answered', async () => {
		world.loaded = false;

		expect(stateOf(await open())).toBe('loading');
	});

	it('when the teacher moves the lesson to another step the page returns to the lesson, once', async () => {
		const root = await open();
		expect(stateOf(root)).toBe('ready');

		world.step = 'vote';
		mounted?.redraw();
		mounted?.redraw();

		expect(routeSet).toHaveBeenCalledTimes(1);
		expect(routeSet).toHaveBeenCalledWith('/m/m1', undefined, { replace: true });
	});

	it('the model page needs only membership, and the options listener is released on leave', async () => {
		const root = await open({ kind: 'model', packId: 'cost-of-living', cardId: 'vat' });
		expect(root.querySelector('[data-testid="model"]')).not.toBeNull();
		close();

		await open();
		close();
		expect(world.stopOptions).toHaveBeenCalledTimes(1);
	});
});
