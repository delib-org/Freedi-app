// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebase', () => ({}));

import { classState } from '@/lib/classroom/classState';
import { rawNeeds, unassignedOf } from '../rawNeeds';
import type { RawNeed } from '../rawNeeds';

const sentence = (uid: string): RawNeed =>
	({ id: uid, need: { uid, needsVersion: 1, text: uid } }) as unknown as RawNeed;

afterEach(() => {
	rawNeeds.all = null;
	classState.roster = [];
});

describe("the teacher's sentences", () => {
	it('leave out a phone whose student went on elsewhere, in the list and the count', () => {
		classState.roster = [
			{ userId: 'old', seatMovedAt: 1 },
			{ userId: 'new' },
		] as unknown as typeof classState.roster;
		rawNeeds.all = [sentence('old'), sentence('new')];
		expect(rawNeeds.all.map(({ id }) => id)).toEqual(['new']);
		expect(unassignedOf({ needsVersion: 1 }).map(({ id }) => id)).toEqual(['new']);
	});
});
