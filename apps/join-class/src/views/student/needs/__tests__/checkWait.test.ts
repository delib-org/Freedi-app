// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { textBody } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable, Statement } from '@freedi/shared-types';

const world = vi.hoisted(() => ({
	docs: {} as Record<string, Record<string, unknown> | undefined>,
	listeners: {} as Record<string, Array<() => void>>,
}));
vi.mock('@/lib/firebase', () => ({
	db: {},
	doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`,
	updateDoc: vi.fn(),
}));
vi.mock('@/lib/resilientListeners', async (original) => ({
	...(await original<typeof import('@/lib/resilientListeners')>()),
	resilientOnSnapshot: (_kind: string, path: string, onNext: (snap: unknown) => void) => {
		(world.listeners[path] ??= []).push(() =>
			onNext({ exists: () => Boolean(world.docs[path]), data: () => world.docs[path] }),
		);

		return () => undefined;
	},
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/user', async (original) => ({
	...(await original<typeof import('@/lib/user')>()),
	getUserState: () => ({ user: { uid: 'me' } }),
}));
vi.mock('@/lib/needs/api', () => ({ classNeedsStudent: vi.fn(), classNeedsTeacher: vi.fn() }));
vi.mock('../../c2/rosterWatch', () => ({
	watchTableRoster: () => ({
		subs: [],
		ready: true,
		sync: () => undefined,
		stop: () => undefined,
	}),
}));

import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { needsStore } from '@/lib/needs/gameListeners';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { Rate } from '../steps/Rate';

const TABLE = 'main1--1';
const OURS = `classGroupProposals/${TABLE}`;
const main = { statementId: 'main1', statementSettings: {} } as unknown as Statement;
const sent = { body: textBody('Our plan'), version: 1, sentAt: 1, sentBy: 'me', hash: 'h1' };

let mounted: Mounted;
let game: ClassNeedsGame;
const find = <T extends HTMLElement>(id: string): T | null =>
	mounted.root.querySelector<T>(`[data-testid="${id}"]`);
const arrives = (data?: Record<string, unknown>): void => {
	world.docs[OURS] = data;
	for (const tell of world.listeners[OURS] ?? []) tell();
	mounted.redraw();
	for (const tell of world.listeners[OURS] ?? []) tell();
	mounted.redraw();
};

beforeEach(() => {
	world.docs = {};
	world.listeners = {};
	classState.table = {
		tableId: TABLE,
		mainId: 'main1',
		n: 1,
		nameIndex: 0,
		writerUid: 'me',
		memberUids: ['me'],
	} as unknown as ClassTable;
	game = gameAt(7, 1);
	needsStore.game = game;
	mounted = mountSmoke(() => m(Rate, { main, game }));
});
afterEach(() => {
	mounted.unmount();
	needsStore.game = null;
	classState.table = null;
});

describe('the phone while the teacher reads', () => {
	it('shows our own proposal and something to think about', () => {
		arrives({ tableId: TABLE, sent });
		expect(find('rate-wait')?.textContent).toContain(t('needs.check.wait'));
		expect(find('check-own')?.textContent).toContain('Our plan');
		expect(mounted.root.textContent).toContain(t('needs.check.meanwhile'));
	});

	it('leaves the meanwhile line out without a proposal', () => {
		arrives({ tableId: TABLE });
		expect(find('check-own')).toBeNull();
		expect(mounted.root.textContent).not.toContain(t('needs.check.meanwhile'));
	});

	it('lets a returned group write again, and waits once it is sent', () => {
		const entry = { hash: 'h1', state: 'returned', by: 'teacher', checkedAt: 2 };
		arrives({ tableId: TABLE, sent, entry });
		expect(find('check-returned')?.textContent).toBe(t('needs.check.returned'));
		expect(find<HTMLTextAreaElement>('ours-text')?.value).toBe('Our plan');
		expect(mounted.root.textContent).not.toContain(t('needs.ours.not_proposal'));
		arrives({ tableId: TABLE, sent: { ...sent, hash: 'h2' }, entry });
		expect(find('check-returned')).toBeNull();
		expect(find('check-own')).not.toBeNull();
	});
});
