// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { StatementSubscription } from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/classroom/studentWrites', () => ({ ensureMemberSubscription: vi.fn() }));
vi.mock('@/lib/user', async (original) => ({
	...(await original<typeof import('@/lib/user')>()),
	getUserState: () => ({ user: { uid: 'me' } }),
}));
vi.mock('@/lib/classroom/seatClaims', () => ({ watchMySeatClaim: () => () => undefined }));
const classNeedsStudent = vi.hoisted(() => vi.fn());
vi.mock('@/lib/needs/api', () => ({ classNeedsStudent, classNeedsTeacher: vi.fn() }));
const classSaveName = vi.hoisted(() => vi.fn());
vi.mock('@/lib/classroom/api', async (load) => ({
	...(await load<typeof import('@/lib/classroom/api')>()),
	classSaveName,
}));

import { classState } from '@/lib/classroom/classState';
import { studentGateOf } from '@/lib/classroom/studentGate';
import { t } from '@/lib/i18n';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { NameGate } from '../../c2/NameGate';
import { MyName } from '../myName';

let mounted: Mounted;
const find = <T extends Element = HTMLElement>(id: string): T =>
	mounted.root.querySelector<T>(`[data-testid="${id}"]`) as T;
const settle = async (): Promise<void> => {
	await new Promise((done) => setTimeout(done, 0));
	mounted.redraw();
};
function write(selector: string, value: string): void {
	const input = mounted.root.querySelector<HTMLInputElement>(selector)!;
	input.value = value;
	input.dispatchEvent(new Event('input'));
	mounted.redraw();
}
const submit = async (selector: string): Promise<void> => {
	mounted.root.querySelector(selector)!.dispatchEvent(new Event('submit'));
	await settle();
};
const taken = { details: { reason: 'name-taken' } };

beforeEach(() => {
	classNeedsStudent.mockReset().mockResolvedValue({ ok: true, seq: 1 });
	classSaveName.mockReset().mockResolvedValue({ name: 'Noa B' });
	classState.mySubscription = {
		userId: 'me',
		user: { displayName: 'Noa' },
	} as StatementSubscription;
});
afterEach(() => {
	mounted.unmount();
	classState.mySubscription = null;
});

describe('a taken name in a needs game', () => {
	const sendTaken = async (): Promise<void> => {
		classSaveName.mockRejectedValue(taken);
		mounted = mountSmoke(() => m(NameGate, { mainId: 'main1', needs: true }));
		write('.name-entry__input', 'Noa');
		await submit('[data-testid="name-gate"]');
	};

	it('asks whether it is them, and yes waits for the teacher', async () => {
		await sendTaken();
		expect(find('name-taken')).not.toBeNull();
		find('return-yes').click();
		await settle();
		expect(classNeedsStudent).toHaveBeenCalledExactlyOnceWith({
			action: 'askReturn',
			mainId: 'main1',
			name: 'Noa',
		});
		expect(find('return-waiting')).not.toBeNull();
		find('return-other').click();
		mounted.redraw();
		expect(mounted.root.textContent).toContain(t('opening.name_in_use'));
	});

	it('before there are groups it is an ordinary taken name', async () => {
		classNeedsStudent.mockResolvedValue({ ok: false, reason: 'no-groups-yet' });
		await sendTaken();
		find('return-yes').click();
		await settle();
		expect(find('name-gate')).not.toBeNull();
		expect(mounted.root.textContent).toContain(t('opening.name_in_use'));
	});
});

describe('the name on the badge', () => {
	it('opens a card that renames, and keeps the text when the name is taken', async () => {
		const game = gameAt(3);
		mounted = mountSmoke(() => m(MyName, { game, name: 'Noa' }));
		find('my-name').click();
		mounted.redraw();
		write('.my-name__input', 'Noa B');
		classSaveName.mockRejectedValueOnce(taken);
		await submit('.my-name__form');
		expect(mounted.root.textContent).toContain(t('opening.name_in_use'));
		expect(mounted.root.querySelector<HTMLInputElement>('.my-name__input')?.value).toBe('Noa B');
		await submit('.my-name__form');
		expect(classSaveName).toHaveBeenLastCalledWith({
			mainId: game.mainId,
			name: 'Noa B',
			change: true,
		});
		expect(mounted.root.querySelector('.my-name__form')).toBeNull();
	});

	it('is plain text once the game ended', () => {
		const game = { ...gameAt(3), status: 'ended' };
		mounted = mountSmoke(() => m(MyName, { game, name: 'Noa' }));
		expect(find('my-name')).toBeNull();
	});
});

describe('the gate of a needs game', () => {
	const user = { displayName: 'Noa' };
	const gate = (sub: Record<string, unknown>, reenter = false, needs = true) =>
		studentGateOf({
			connected: false,
			user,
			sub: sub as never,
			subLoaded: true,
			reenter,
			needs,
		});

	it('tells the old phone that the seat moved, and lets it come in again', () => {
		const moved = { user: { displayName: 'Noa' }, seatMovedAt: 1 };
		expect(gate(moved)).toBe('seat-moved');
		expect(gate(moved, true)).toBe('name');
		expect(gate(moved, false, false)).toBe('none');
	});

	it('lets nobody play without a name', () => {
		expect(gate({ user: { displayName: ' ' } })).toBe('name');
		expect(gate({ user: { displayName: 'Noa' } })).toBe('none');
	});
});
