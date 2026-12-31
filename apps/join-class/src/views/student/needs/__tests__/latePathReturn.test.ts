// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassSeatClaim, Statement, StatementSubscription } from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({ db: {}, doc: vi.fn() }));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/classroom/studentWrites', () => ({
	setMySide: vi.fn(),
	ensureMemberSubscription: vi.fn(),
}));
vi.mock('@/lib/user', async (original) => ({
	...(await original<typeof import('@/lib/user')>()),
	getUserState: () => ({ user: { uid: 'me' } }),
}));
const claims = vi.hoisted(() => ({
	push: (_claim: unknown): void => undefined,
}));
vi.mock('@/lib/classroom/seatClaims', () => ({
	watchMySeatClaim: (_mainId: string, _uid: string, onClaim: (claim: unknown) => void) => {
		claims.push = onClaim;

		return () => undefined;
	},
}));
vi.mock('@/lib/needs/myDocs', async (original) => ({
	...(await original<typeof import('@/lib/needs/myDocs')>()),
	watchMyChoice: () => ({ value: null, stop: () => undefined }),
}));
vi.mock('../../c2/rosterWatch', () => ({
	watchTableRoster: () => ({ subs: [], ready: true, sync: vi.fn(), stop: vi.fn() }),
}));
const classNeedsStudent = vi.hoisted(() => vi.fn());
vi.mock('@/lib/needs/api', () => ({ classNeedsStudent, classNeedsTeacher: vi.fn() }));

import { classState } from '@/lib/classroom/classState';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { LatePath } from '../steps/LatePath';

const main = { statementId: 'main1', statementSettings: {} } as unknown as Statement;
let mounted: Mounted;
const find = (id: string): HTMLElement | null =>
	mounted.root.querySelector(`[data-testid="${id}"]`);
const settle = async (): Promise<void> => {
	await new Promise((done) => setTimeout(done, 0));
	mounted.redraw();
};
const answer = async (status: ClassSeatClaim['status']): Promise<void> => {
	claims.push({ status } as ClassSeatClaim);
	await settle();
};
const sent = (): string[] => classNeedsStudent.mock.calls.map(([req]) => req.action);

beforeEach(() => {
	classNeedsStudent.mockReset().mockResolvedValue({ ok: true, seq: 1 });
	classState.mySide = { side: 50 } as typeof classState.mySide;
	classState.mySubscription = {
		userId: 'me',
		user: { displayName: 'Noa' },
	} as StatementSubscription;
	mounted = mountSmoke(() => m(LatePath, { main, game: gameAt(4) }));
});
afterEach(() => {
	mounted.unmount();
	classState.mySubscription = null;
	classState.mySide = null;
});

describe('a latecomer who says they were in the game', () => {
	it('is not turned into a new student by a refusal: both choices stay', async () => {
		classNeedsStudent.mockResolvedValue({ ok: false, reason: 'not-now' });
		find('return-yes')?.click();
		await settle();
		expect(find('return-denied')).not.toBeNull();
		expect(find('return-yes')).not.toBeNull();
		expect(find('return-no')).not.toBeNull();
		expect(sent()).toEqual(['askReturn']);
	});

	it('may ask again after the teacher said no, or come in as new', async () => {
		find('return-yes')?.click();
		await settle();
		await answer('pending');
		await answer('denied');
		expect(find('return-denied')).not.toBeNull();
		find('return-yes')?.click();
		await settle();
		expect(sent()).toEqual(['askReturn', 'askReturn']);
		await answer('pending');
		expect(find('return-waiting')).not.toBeNull();
		await answer('denied');
		find('return-no')?.click();
		await settle();
		expect(sent()[sent().length - 1]).toBe('lateJoin');
	});

	it('goes on to a seat once approved, when neither phone had a group', async () => {
		find('return-yes')?.click();
		await settle();
		await answer('pending');
		expect(sent()).toEqual(['askReturn']);
		await answer('approved');
		await settle();
		expect(find('return-waiting')).toBeNull();
		expect(sent()).toEqual(['askReturn', 'lateJoin']);
	});
});
