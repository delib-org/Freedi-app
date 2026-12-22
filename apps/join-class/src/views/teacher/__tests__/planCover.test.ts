// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassPlan } from '@freedi/shared-types';

vi.mock('@/lib/i18n', () => ({
	t: (key: string, params?: Record<string, unknown>): string =>
		params ? `${key}|${JSON.stringify(params)}` : key,
	getLang: () => 'he',
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/firebase', () => ({ db: {}, doc: vi.fn(), getDoc: vi.fn() }));
vi.mock('@/lib/user', () => ({ getUserState: () => ({ user: { uid: 'teacher-1' } }) }));
vi.mock('@/lib/removal', () => ({ applyRemoval: vi.fn() }));
const api = vi.hoisted(() => ({ classPlanCover: vi.fn() }));
vi.mock('@/lib/classroom/api', () => api);

import { renderCover } from '../gameCover';
import { paintCover, removeCover, renderCoverStatus, resetCoverState } from '../CoverControl';
import { renderPlanMenu } from '../PlanMenu';

/** Trello uN2nIiDM: an AI picture for a plan's cover, from the card's "more" menu. */

const plan = (extra: Partial<ClassPlan> = {}): ClassPlan => ({
	planId: 'p1',
	title: 'The yard',
	ownerUid: 'teacher-1',
	createdAt: 1,
	lastUpdate: 1,
	...extra,
});

function flatten(node: m.Children, out: m.Vnode[] = []): m.Vnode[] {
	if (Array.isArray(node)) node.forEach((c) => flatten(c, out));
	else if (node && typeof node === 'object') {
		const v = node as m.Vnode;
		out.push(v);
		flatten(v.children as m.Children, out);
	}

	return out;
}

const actionsOf = (p: ClassPlan, cover = true): string[] =>
	flatten(renderPlanMenu(p, { addsActivity: false, cover, entries: [] }))
		.map((v) => (v.attrs as { 'data-action'?: string } | null)?.['data-action'])
		.filter((a): a is string => typeof a === 'string');

beforeEach(() => {
	resetCoverState();
	api.classPlanCover.mockReset();
});

describe('the plan menu and the AI picture', () => {
	it('with no picture offers one item to make it', () => {
		const actions = actionsOf(plan()).filter((a) => a.startsWith('cover'));

		expect(actions).toEqual(['cover-paint']);
	});

	it('with a picture offers a new one and removing it', () => {
		const actions = actionsOf(plan({ coverUrl: 'https://x/c.webp' })).filter((a) =>
			a.startsWith('cover'),
		);

		expect(actions).toEqual(['cover-paint', 'cover-remove']);
	});

	it('offers nothing where the card shows no cover (the editor)', () => {
		expect(actionsOf(plan(), false).filter((a) => a.startsWith('cover'))).toEqual([]);
	});
});

describe('the cover', () => {
	const classes = (v: m.Vnode): string =>
		String((v.attrs as { className?: string }).className ?? '');

	it('draws the picture as a decorative image when the plan has one, and no shapes', () => {
		const nodes = flatten(renderCover('needs', 'medium', { url: 'https://x/c.webp' }));
		const img = nodes.find((v) => v.tag === 'img');

		expect(img?.attrs).toMatchObject({ src: 'https://x/c.webp', alt: '' });
		expect(nodes.some((v) => String(v.tag) === 'span')).toBe(true);
		expect(
			flatten(renderCover('needs', 'medium', { url: 'https://x/c.webp' })).length,
		).toBeLessThan(flatten(renderCover('needs')).length);
	});

	it('keeps the drawn shapes with no picture, and marks a busy one', () => {
		const drawn = renderCover('classic');
		expect(flatten(drawn).some((v) => v.tag === 'img')).toBe(false);
		expect(classes(renderCover('classic', 'medium', { busy: true }))).toContain('game-cover--busy');
	});
});

describe('making and removing the picture', () => {
	it('asks the server to paint, and says it is busy meanwhile', async () => {
		let finish: (value: unknown) => void = () => undefined;
		api.classPlanCover.mockReturnValue(new Promise((resolve) => (finish = resolve)));
		const pending = paintCover(plan());

		expect(api.classPlanCover).toHaveBeenCalledWith({ planId: 'p1', action: 'paint' });
		expect(JSON.stringify(renderCoverStatus(plan()))).toContain('classPlan.cover.busy');
		finish({});
		await pending;
		expect(renderCoverStatus(plan())).toBeNull();
	});

	it('does not start a second painting while one runs', async () => {
		let finish: (value: unknown) => void = () => undefined;
		api.classPlanCover.mockReturnValue(new Promise((resolve) => (finish = resolve)));
		const first = paintCover(plan());
		void paintCover(plan());
		finish({});
		await first;

		expect(api.classPlanCover).toHaveBeenCalledTimes(1);
	});

	it('says the day is used up when the server refuses with cover-limit', async () => {
		api.classPlanCover.mockRejectedValue({ details: { reason: 'cover-limit' } });
		await paintCover(plan());

		expect(JSON.stringify(renderCoverStatus(plan()))).toContain('classPlan.cover.limit');
	});

	it('shows a short error line with retry when painting fails', async () => {
		api.classPlanCover.mockRejectedValue(new Error('boom'));
		await paintCover(plan());

		expect(JSON.stringify(renderCoverStatus(plan()))).toContain('classPlan.cover.failed');
	});

	it('removes the picture through the same callable', async () => {
		api.classPlanCover.mockResolvedValue({});
		await removeCover(plan({ coverUrl: 'https://x/c.webp' }));

		expect(api.classPlanCover).toHaveBeenCalledWith({ planId: 'p1', action: 'remove' });
	});
});
