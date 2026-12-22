import { describe, expect, it, vi } from 'vitest';
import { emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';
import { refusesStart } from '../classFormState';
import { planStateOf } from '../planReadinessView';
import { startFailureOf } from '../startFailure';

vi.mock('@/lib/firebase', () => ({}));

describe('the start form and a plan that is not ready', () => {
	it('refuses a needs game that still lacks something', () => {
		expect(refusesStart(planStateOf('משחק', needsSnapshot()))).toBe(true);
	});

	it("does not refuse today's game, whatever it holds", () => {
		expect(refusesStart(planStateOf('משחק', emptySnapshot()))).toBe(false);
	});

	it('does not refuse while the plan is not read', () => {
		expect(refusesStart(null)).toBe(false);
	});

	it('does not refuse a plan that is ready', () => {
		const base = needsSnapshot();
		const ready = {
			...base,
			questions: [{ key: 'q', text: 'שאלה', order: 0, classRole: 'challenge' }],
			introVideos: [{ id: 'v', title: '', url: 'https://youtu.be/abc' }],
			sideClaims: { a: 'א', b: 'ב' },
			settings: { ...base.settings, sideQuestion: 'מה בוחרים?' },
		};

		expect(refusesStart(planStateOf('משחק', ready))).toBe(false);
	});
});

describe("the server's refusal", () => {
	it('is told apart from a failure and from a missing permission', () => {
		expect(
			startFailureOf({
				code: 'functions/failed-precondition',
				details: { reason: 'plan-not-ready' },
			}),
		).toBe('not_ready');
		expect(startFailureOf({ code: 'functions/failed-precondition' })).toBe('failed');
		expect(startFailureOf({ code: 'functions/permission-denied' })).toBe('not_yours');
	});
});
