// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type {
	ClassNeedsResponse,
	ClassNeedsTeacherRequest,
	ClassResolveSeatClaimRequest,
	ClassSeatClaim,
} from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
const teacher = vi.hoisted(() =>
	vi.fn<(req: ClassNeedsTeacherRequest) => Promise<ClassNeedsResponse>>(),
);
vi.mock('@/lib/needs/api', () => ({ classNeedsTeacher: teacher, classNeedsStudent: vi.fn() }));
const resolve = vi.hoisted(() => vi.fn<(req: ClassResolveSeatClaimRequest) => Promise<unknown>>());
vi.mock('@/lib/classroom/api', async (load) => ({
	...(await load<typeof import('@/lib/classroom/api')>()),
	classResolveSeatClaim: resolve,
}));

import { classState } from '@/lib/classroom/classState';
import { namelessCount, rosterStudents } from '@/lib/classroom/consoleHelpers';
import { BUSY_RETRY_MS, seatClaimState } from '@/lib/classroom/seatClaims';
import { t } from '@/lib/i18n';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { ReturnRows } from '../returnRows';
import { TextsPeople } from '../textsPeople';

const sub = (userId: string, displayName: string, extra: Record<string, unknown> = {}) => ({
	userId,
	role: 'member',
	user: { displayName },
	...extra,
});

const claim = (requesterUid: string, fullName: string): ClassSeatClaim =>
	({
		claimId: `${requesterUid}--main1`,
		mainId: 'main1',
		requesterUid,
		fullName,
		seatId: '',
		status: 'pending',
		createdAt: 1,
		lastUpdate: 1,
	}) as ClassSeatClaim;

let mounted: Mounted;
const all = <T extends Element = HTMLElement>(selector: string): T[] => [
	...mounted.root.querySelectorAll<T>(selector),
];
const find = <T extends Element = HTMLElement>(id: string): T =>
	mounted.root.querySelector<T>(`[data-testid="${id}"]`) as T;
const settle = async (ms = 0): Promise<void> => {
	await vi.advanceTimersByTimeAsync(ms);
	mounted.redraw();
};
function choose(id: string, value: string): void {
	const select = find<HTMLSelectElement>(id);
	select.value = value;
	select.dispatchEvent(new Event('change'));
	mounted.redraw();
}

beforeEach(() => {
	vi.useFakeTimers();
	teacher.mockReset().mockResolvedValue({ ok: true, seq: 1 });
	resolve.mockReset().mockResolvedValue({ status: 'approved' });
	classState.rosterLoaded = true;
	classState.roster = [
		sub('b', 'Dana'),
		sub('a', 'Ami <b>'),
		sub('gone', 'Old phone', { seatMovedAt: 1 }),
		sub('empty', '  '),
		sub('teacher', 'Teacher', { role: 'admin' }),
	] as unknown as typeof classState.roster;
	seatClaimState.claims = [];
	seatClaimState.failed = false;
});
afterEach(() => {
	mounted?.unmount();
	vi.useRealTimers();
});

describe('who is in', () => {
	it('is the named students whose seat did not move; the nameless are counted', () => {
		expect(rosterStudents(classState.roster).map(({ uid }) => uid)).toEqual(['a', 'b']);
		expect(namelessCount(classState.roster)).toBe(1);
	});

	it('lists them sorted, as text, and a press opens a card that fixes the name', async () => {
		mounted = mountSmoke(() => m(TextsPeople, { game: gameAt(0) }));
		const names = all('button.needs-names__name');
		expect(names.map((el) => el.textContent)).toEqual(['Ami <b>', 'Dana']);
		expect(mounted.root.querySelector('.needs-names b')).toBeNull();
		names[1].click();
		mounted.redraw();
		const input = mounted.root.querySelector<HTMLInputElement>('.needs-name-form__input')!;
		input.value = 'Dana L';
		input.dispatchEvent(new Event('input'));
		mounted.redraw();
		teacher.mockResolvedValueOnce({ ok: false, reason: 'name-taken' });
		find('name-fix').click();
		await settle();
		expect(find('name-sheet').textContent).toContain(t('opening.name_in_use'));
		find('name-fix').click();
		await settle();
		expect(teacher).toHaveBeenLastCalledWith({
			action: 'renameStudent',
			mainId: 'main1',
			uid: 'b',
			name: 'Dana L',
		});
	});

	it('joins two names only on a second press', async () => {
		mounted = mountSmoke(() => m(TextsPeople, { game: gameAt(0) }));
		all('button.needs-names__name')[0].click();
		mounted.redraw();
		choose('name-same-as', 'b');
		expect(teacher).not.toHaveBeenCalled();
		find('name-join').click();
		await settle();
		expect(teacher).toHaveBeenCalledExactlyOnceWith({
			action: 'joinIdentities',
			mainId: 'main1',
			fromUid: 'a',
			heldUid: 'b',
		});
	});

	it.each([
		['the other came in first', 1, 2],
		['the opened one came in first', 2, 1],
	])('the second press names who stays: %s', (_, b, a) => {
		classState.roster = [
			sub('a', 'Ami', { createdAt: a }),
			sub('b', 'Dana', { createdAt: b }),
		] as unknown as typeof classState.roster;
		mounted = mountSmoke(() => m(TextsPeople, { game: gameAt(0) }));
		all('button.needs-names__name')[0].click();
		mounted.redraw();
		choose('name-same-as', 'b');
		const stays = b < a ? 'Dana' : 'Ami';
		expect(find('name-join').textContent).toBe(`${t('needs.return.same_as')} ${stays}`);
	});

	it('names nobody as staying when it cannot tell', () => {
		mounted = mountSmoke(() => m(TextsPeople, { game: gameAt(0) }));
		all('button.needs-names__name')[0].click();
		mounted.redraw();
		choose('name-same-as', 'b');
		expect(find('name-join').textContent).toBe(t('needs.return.same_as'));
	});
});

describe('a request to come back', () => {
	it('is approved with one press when one student has the name, and tried again while busy', async () => {
		seatClaimState.claims = [claim('new', 'dana')];
		resolve.mockRejectedValueOnce({ details: { reason: 'not-now' } });
		mounted = mountSmoke(() => m(ReturnRows, { mainId: 'main1' }));
		find('return-approve').click();
		await settle(BUSY_RETRY_MS);
		expect(resolve).toHaveBeenCalledTimes(2);
		expect(resolve).toHaveBeenLastCalledWith({
			mainId: 'main1',
			requesterUid: 'new',
			approve: true,
			heldUid: 'b',
			claimName: 'dana',
		});
		expect(seatClaimState.failed).toBe(false);
	});

	it('drops her pick when the request changes its name', () => {
		seatClaimState.claims = [claim('new', 'Dan')];
		mounted = mountSmoke(() => m(TextsPeople, { game: gameAt(0) }));
		choose('return-pick', 'b');
		expect(find('return-approve')).not.toBeNull();
		seatClaimState.claims = [claim('new', 'Someone Else')];
		mounted.redraw();
		expect(find('return-approve')).toBeNull();
	});

	it('with no such name the bar sends her to the private page, where she picks', async () => {
		seatClaimState.claims = [claim('new', 'Dan')];
		mounted = mountSmoke(() => m(ReturnRows, { mainId: 'main1' }));
		expect(find('return-approve')).toBeNull();
		expect(find('return-who')).not.toBeNull();
		mounted.unmount();
		mounted = mountSmoke(() => m(TextsPeople, { game: gameAt(0) }));
		expect(find('return-approve')).toBeNull();
		// The closest name first.
		expect(all<HTMLOptionElement>('[data-testid="return-pick"] option')[1].value).toBe('b');
		choose('return-pick', 'b');
		find('return-approve').click();
		await settle();
		expect(resolve).toHaveBeenCalledExactlyOnceWith({
			mainId: 'main1',
			requesterUid: 'new',
			approve: true,
			heldUid: 'b',
			claimName: 'Dan',
		});
	});
});
