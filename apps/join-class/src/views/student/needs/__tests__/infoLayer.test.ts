// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { classNeedId } from '@freedi/shared-types';
import type { ClassNeedsGame, Statement } from '@freedi/shared-types';

const world = vi.hoisted(() => ({
	main: null as unknown,
	blocks: vi.fn<(mainId: string) => Promise<unknown[]>>(async () => []),
	report: vi.fn(),
}));
vi.mock('@/lib/firebase', () => ({ db: {} }));
vi.mock('@/lib/sentry', () => ({ captureException: world.report }));
vi.mock('@/lib/classroom/introData', () => ({ fetchIntroBlocks: world.blocks }));
vi.mock('@/lib/store', async (original) => ({
	...(await original<typeof import('@/lib/store')>()),
	getMainStatement: () => world.main,
}));

import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { NeedsFrame } from '../NeedsFrame';

const STORY = 'Dor was not invited.';
const VIDEO = { id: 'v1', title: 'The story', url: 'https://youtu.be/abcdefghijk' };
const mainOf = (change: Partial<Statement> = {}): Statement =>
	({
		statementId: 'main1',
		description: STORY,
		statementSettings: { introVideos: [VIDEO] },
		...change,
	}) as unknown as Statement;

let mounted: Mounted;
let game: ClassNeedsGame;

const find = <T extends HTMLElement>(selector: string): T | null =>
	mounted.root.querySelector<T>(selector);
const layer = (): HTMLElement | null => find('[data-testid="needs-info"]');
const openButton = (): HTMLElement | null => find('[data-testid="needs-info-open"]');

function mount(next: ClassNeedsGame): void {
	game = next;
	mounted = mountSmoke(() => m(NeedsFrame, { game }, m('textarea')));
}

function open(): void {
	openButton()?.click();
	mounted.redraw();
}

/** Back in jsdom is asynchronous, as in a browser. */
async function leave(press: () => void): Promise<void> {
	const left = new Promise((done) => window.addEventListener('popstate', done, { once: true }));
	press();
	await left;
	mounted.redraw();
}

beforeEach(() => {
	world.main = mainOf();
	world.blocks.mockReset().mockResolvedValue([]);
	world.report.mockReset();
});
afterEach(async () => {
	if (layer()) await leave(() => window.history.back());
	mounted.unmount();
});

describe('the information over the work', () => {
	it('is not offered while the class waits for the start', () => {
		mount(gameAt(0));

		expect(openButton()).toBeNull();
	});

	it('shows the question, the story, the videos and the needs of the class', () => {
		mount(gameAt(4, 0, { needs: [{ needId: classNeedId(1), text: 'To belong', sourceCount: 1 }] }));
		open();

		const text = layer()?.textContent ?? '';
		for (const part of [game.question, STORY, VIDEO.title, 'To belong']) {
			expect(text).toContain(part);
		}
	});

	it('leaves out what the lesson does not have, and does not ask the server for it', () => {
		world.main = mainOf({ description: '', statementSettings: {} } as Partial<Statement>);
		mount(gameAt(4));
		open();

		expect(layer()?.textContent).toBe(game.question);
		expect(world.blocks).not.toHaveBeenCalled();
	});

	it('keeps the plain story when the formatted one cannot be read', async () => {
		world.blocks.mockRejectedValue(new Error('offline'));
		mount(gameAt(4));
		open();
		await vi.waitFor(() => expect(world.report).toHaveBeenCalled());
		mounted.redraw();

		expect(layer()?.textContent).toContain(STORY);
	});

	it.each([
		['its button', () => find('.sheet__close')?.click()],
		['the Back of the phone', () => window.history.back()],
	])('closes with %s, and the text a student typed is still there', async (_how, press) => {
		mount(gameAt(4));
		const box = find<HTMLTextAreaElement>('textarea');
		if (box) box.value = 'half a sentence';
		open();
		expect(layer()).not.toBeNull();
		await leave(press);

		expect(layer()).toBeNull();
		expect(find('textarea')).toBe(box);
		expect(box?.value).toBe('half a sentence');
	});

	it('stays open when the class moves inside the step, and closes when the step changes', async () => {
		mount(gameAt(4, 0));
		open();
		game = gameAt(4, 1);
		mounted.redraw();
		expect(layer()).not.toBeNull();

		game = gameAt(5);
		mounted.redraw();
		expect(layer()).toBeNull();
		await leave(() => window.history.back());
	});
});
