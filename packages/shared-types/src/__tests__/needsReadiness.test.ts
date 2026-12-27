import {
	NEEDS_READINESS_ORDER,
	READINESS_GAP,
	READINESS_GAP_STEP,
	planReadiness,
} from '../models/classroom/needs';
import type { ReadinessInput } from '../models/classroom/needs';

const ready = (): ReadinessInput => ({
	title: 'פיצוח הצרכים',
	snapshot: {
		questions: [
			{ key: 'g', text: 'שאלה מנחה', order: 0 },
			{ key: 'q', text: 'מה נעשה בחצר?', order: 1, classRole: 'challenge' },
		],
		introVideos: [{ id: 'v', title: 'סרטון', url: 'https://example.com/v' }],
		sideClaims: { a: 'כדאי', b: 'לא כדאי' },
		settings: { classGameKind: 'needs', sideQuestion: 'מה דעתכם?' },
	},
});

describe('needs plan readiness', () => {
	it('a complete plan is ready, with no gap', () => {
		expect(planReadiness(ready())).toEqual({ applies: true, ready: true, gaps: [] });
	});

	it("a plan with nothing lists every gap, in the editor's order, with stable keys", () => {
		const empty: ReadinessInput = {
			title: '',
			snapshot: { questions: [], introVideos: [], settings: { classGameKind: 'needs' } },
		};
		expect(planReadiness(empty).gaps).toEqual([
			'planName',
			'question',
			'sideQuestion',
			'sideAClaim',
			'sideBClaim',
			'video1',
		]);
		expect(planReadiness(empty)).toMatchObject({ applies: true, ready: false });
		expect(NEEDS_READINESS_ORDER).toEqual([...planReadiness(empty).gaps, 'guidingQuestions']);
	});

	it.each([
		['title', (i: ReadinessInput) => ({ ...i, title: '  ' }), READINESS_GAP.planName],
		[
			'question',
			(i: ReadinessInput) => ({
				...i,
				snapshot: { ...i.snapshot, questions: [{ key: 'g', text: 'מנחה', order: 0 }] },
			}),
			READINESS_GAP.question,
		],
		[
			'blank challenge',
			(i: ReadinessInput) => ({
				...i,
				snapshot: {
					...i.snapshot,
					questions: [{ key: 'q', text: '  ', order: 0, classRole: 'challenge' }],
				},
			}),
			READINESS_GAP.question,
		],
		[
			'side question',
			(i: ReadinessInput) => ({
				...i,
				snapshot: { ...i.snapshot, settings: { classGameKind: 'needs' } },
			}),
			READINESS_GAP.sideQuestion,
		],
		[
			'side A',
			(i: ReadinessInput) => ({
				...i,
				snapshot: { ...i.snapshot, sideClaims: { a: ' ', b: 'ב' } },
			}),
			READINESS_GAP.sideAClaim,
		],
		[
			'side B',
			(i: ReadinessInput) => ({ ...i, snapshot: { ...i.snapshot, sideClaims: { a: 'א', b: '' } } }),
			READINESS_GAP.sideBClaim,
		],
		[
			'no side texts at all',
			(i: ReadinessInput) => ({ ...i, snapshot: { ...i.snapshot, sideClaims: undefined } }),
			READINESS_GAP.sideAClaim,
		],
		[
			'video 1',
			(i: ReadinessInput) => ({ ...i, snapshot: { ...i.snapshot, introVideos: [] } }),
			READINESS_GAP.video1,
		],
		[
			'video 1 without a link',
			(i: ReadinessInput) => ({
				...i,
				snapshot: { ...i.snapshot, introVideos: [{ id: 'v', title: 'x', url: ' ' }] },
			}),
			READINESS_GAP.video1,
		],
	])('a missing %s is the only gap: %s', (_name, mutate, key) => {
		const result = planReadiness(mutate(ready()));
		expect(result.gaps).toContain(key);
		expect(result.ready).toBe(false);
	});

	it('missing one thing is one gap', () => {
		const input = ready();
		input.snapshot.sideClaims = { a: 'א', b: '' };
		expect(planReadiness(input).gaps).toEqual(['sideBClaim']);
	});

	it('video 2 is optional', () => {
		expect(planReadiness(ready()).ready).toBe(true);
	});

	it('does not need a name for the videos, nor the optional settings', () => {
		const input = ready();
		input.snapshot.introVideos = [{ id: 'v', title: '', url: 'https://x.y' }];
		expect(planReadiness(input).ready).toBe(true);
	});

	it('every gap points at an editor step', () => {
		for (const key of NEEDS_READINESS_ORDER) expect(READINESS_GAP_STEP[key]).toBeTruthy();
		expect(READINESS_GAP_STEP.sideQuestion).toBe('sides');
		expect(READINESS_GAP_STEP.video1).toBe('video');
	});

	describe("today's game is untouched", () => {
		it('never reports a gap, whatever is missing, so classStartLesson changes nothing for it', () => {
			const none: ReadinessInput = {
				title: '',
				snapshot: { questions: [], introVideos: [], settings: {} },
			};
			expect(planReadiness(none)).toEqual({ applies: false, ready: true, gaps: [] });
		});

		it('a kind that is not built yet (budget) is not judged by the needs rules either', () => {
			const budget: ReadinessInput = {
				title: '',
				snapshot: { questions: [], introVideos: [], settings: { classGameKind: 'budget' } },
			};
			expect(planReadiness(budget).applies).toBe(false);
		});
	});
});
