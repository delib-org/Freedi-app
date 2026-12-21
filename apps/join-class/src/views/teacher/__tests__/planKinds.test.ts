import { describe, expect, it } from 'vitest';
import { emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';
import { OFFERED_KINDS, PART_IDS, kindOf, newSnapshotOf } from '../planKinds';

describe("the page that prepares today's game", () => {
	it('shows the four parts it always showed, in that order', () => {
		expect(PART_IDS).toEqual(['question', 'sides', 'talk', 'look']);
	});
});

describe('the kind of an activity', () => {
	it("is today's game when the snapshot names none", () => {
		expect(kindOf(emptySnapshot())).toBe('classic');
		expect(kindOf(undefined)).toBe('classic');
	});

	it('is the needs game when the snapshot says so', () => {
		expect(kindOf(needsSnapshot())).toBe('needs');
	});

	it('does not know a kind that is not built', () => {
		const budget = { ...emptySnapshot(), settings: { classGameKind: 'budget' } };

		expect(kindOf(budget)).toBe('classic');
	});
});

describe('creation', () => {
	it("offers the needs game and today's game, and nothing about kind B", () => {
		expect(OFFERED_KINDS).toEqual(['needs', 'classic']);
	});

	it('writes a snapshot of the chosen kind', () => {
		expect(kindOf(newSnapshotOf('needs', 'he'))).toBe('needs');
		expect(newSnapshotOf('classic', 'he')).toEqual(emptySnapshot('he'));
	});
});
