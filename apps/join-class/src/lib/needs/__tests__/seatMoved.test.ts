// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClassComparison, StatementSubscription } from '@freedi/shared-types';

const writes = vi.hoisted(() => ({ setDoc: vi.fn(), updateDoc: vi.fn() }));
vi.mock('@/lib/firebase', () => ({
	db: {},
	doc: vi.fn(),
	deleteField: vi.fn(),
	setDoc: writes.setDoc,
	updateDoc: writes.updateDoc,
}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/user', async (original) => ({
	...(await original<typeof import('@/lib/user')>()),
	getUserState: () => ({ user: { uid: 'me' } }),
}));

import { classState } from '@/lib/classroom/classState';
import { saveMyPicks } from '../choiceStore';
import { savePlacements } from '../comparison';

const set = { mainId: 'main1', uid: 'me', rows: [], cards: [] } as unknown as ClassComparison;
const saveAll = async (): Promise<void> => {
	await saveMyPicks({ mainId: 'main1', needsVersion: 1 }, ['n1']);
	await savePlacements(set, {});
};

afterEach(() => {
	classState.mySubscription = null;
	writes.setDoc.mockReset();
	writes.updateDoc.mockReset();
});

describe('a phone whose student went on elsewhere', () => {
	it('writes no more, also from a screen that is closing', async () => {
		classState.mySubscription = { seatMovedAt: 1 } as StatementSubscription;
		await saveAll();
		expect(writes.setDoc).not.toHaveBeenCalled();
		expect(writes.updateDoc).not.toHaveBeenCalled();
	});

	it('writes as ever otherwise', async () => {
		classState.mySubscription = {} as StatementSubscription;
		await saveAll();
		expect(writes.setDoc).toHaveBeenCalledOnce();
		expect(writes.updateDoc).toHaveBeenCalledOnce();
	});
});
