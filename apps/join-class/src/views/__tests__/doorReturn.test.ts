// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

const getDoc = vi.hoisted(() => vi.fn());
const userState = vi.hoisted(() => ({ user: { uid: 'u' } as { uid: string } | null }));

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/firebase', () => ({ db: {}, doc: () => ({}), getDoc }));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/user', () => ({
	getUserState: () => userState,
	waitForAuthReady: async () => undefined,
}));

import { lastGame, rememberGame } from '@/lib/lastGame';
import { ReturnToGame } from '../doorReturn';
import { mountSmoke, type Mounted } from './mountSmoke';

let mounted: Mounted | null = null;
const routeSet = vi.fn();

function lesson(settings: Record<string, unknown> = {}): {
	exists: () => boolean;
	data: () => unknown;
} {
	return {
		exists: () => true,
		data: () => ({
			statementId: 'm1',
			statementSettings: { lessonPlan: { steps: ['waiting'], stepIndex: 0 }, ...settings },
		}),
	};
}

const ENDED = lesson({ lessonPlan: { steps: ['waiting'], stepIndex: 0, status: 'ended' } });

async function open(): Promise<HTMLElement> {
	mounted = mountSmoke(() => m(ReturnToGame));
	await new Promise((done) => setTimeout(done, 0));
	m.redraw.sync();

	return mounted.root;
}

const button = (root: HTMLElement): HTMLButtonElement | null =>
	root.querySelector('[data-testid="back-to-game"]');

async function press(root: HTMLElement): Promise<void> {
	button(root)?.click();
	await new Promise((done) => setTimeout(done, 0));
	m.redraw.sync();
}

describe('back to your game, on the front door', () => {
	beforeEach(() => {
		localStorage.clear();
		userState.user = { uid: 'u' };
		getDoc.mockReset();
		getDoc.mockResolvedValue(lesson());
		routeSet.mockReset();
		vi.spyOn(m.route, 'set').mockImplementation(routeSet);
		rememberGame('m1', 'The playground');
	});

	afterEach(() => {
		mounted?.unmount();
		mounted = null;
		vi.restoreAllMocks();
	});

	it('offers a game that is on, with its title, and never jumps by itself', async () => {
		const root = await open();
		expect(button(root)?.textContent).toContain('front.back');
		expect(button(root)?.textContent).toContain('The playground');
		expect(routeSet).not.toHaveBeenCalled();
		await press(root);
		expect(routeSet).toHaveBeenCalledWith('/m/m1');
	});

	it('offers a paused game', async () => {
		getDoc.mockResolvedValue(
			lesson({ lessonPlan: { steps: ['waiting'], stepIndex: 0, status: 'paused' } }),
		);
		expect(button(await open())).not.toBeNull();
	});

	it('offers nothing for an ended, removed or missing game, and forgets it', async () => {
		for (const answer of [ENDED, lesson({ lessonRemovedAt: 5 }), { exists: () => false }]) {
			rememberGame('m1', 'x');
			getDoc.mockResolvedValue(answer);
			expect(button(await open())).toBeNull();
			expect(lastGame()).toBeNull();
			mounted?.unmount();
		}
		mounted = null;
	});

	it('says so, and stays at the door, when the game ended before the press', async () => {
		const root = await open();
		getDoc.mockResolvedValue(ENDED);
		await press(root);
		expect(root.textContent).toContain('front.back.over');
		expect(button(root)).toBeNull();
		expect(routeSet).not.toHaveBeenCalled();
	});

	it('keeps the offer when the game cannot be read just now', async () => {
		getDoc.mockRejectedValue(Object.assign(new Error('offline'), { code: 'unavailable' }));
		expect(button(await open())).not.toBeNull();
	});

	it('reads nothing on a phone with no sign-in', async () => {
		userState.user = null;
		expect(button(await open())).toBeNull();
		expect(getDoc).not.toHaveBeenCalled();
	});
});
