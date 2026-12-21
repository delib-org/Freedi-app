import { describe, expect, it } from 'vitest';
import { emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';
import {
	OFFERED_KINDS,
	PART_IDS,
	PLAN_KIND,
	hasSteps,
	kindOf,
	newSnapshotOf,
	partsOfKind,
} from '../planKinds';

describe('which parts a kind shows', () => {
	it("today's game shows the four parts it always showed, in that order", () => {
		expect(partsOfKind(PLAN_KIND.classic)).toEqual(['question', 'sides', 'talk', 'look']);
	});

	it('a needs game shows the question, the sides, the rules, the steps and the language', () => {
		expect(partsOfKind(PLAN_KIND.needs)).toEqual(['question', 'sides', 'rules', 'steps', 'look']);
	});

	it("never shows the table talk of today's game", () => {
		expect(partsOfKind(PLAN_KIND.needs)).not.toContain('talk');
		expect(partsOfKind(PLAN_KIND.classic)).not.toContain('rules');
		expect(partsOfKind(PLAN_KIND.classic)).not.toContain('steps');
	});

	it('draws only parts that exist', () => {
		for (const kind of Object.values(PLAN_KIND)) {
			for (const part of partsOfKind(kind)) expect(PART_IDS).toContain(part);
		}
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

	it('plans steps for the needs game only', () => {
		expect(hasSteps('needs')).toBe(true);
		expect(hasSteps('classic')).toBe(false);
	});
});
