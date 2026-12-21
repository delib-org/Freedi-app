import { describe, expect, it } from 'vitest';
import { emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';
import { t } from '@/lib/i18n';
import teacherHe from '@/lib/locales/teacher/teacher-he';
import { gapHref, gapLinesOf, missingParts, planStateOf } from '../planReadinessView';
import { stateWords } from '../PlanStateLine';
import type { ClassGameSnapshot } from '@freedi/shared-types';

const filled = (): ClassGameSnapshot => {
	const base = needsSnapshot();

	return {
		...base,
		questions: [{ key: 'q', text: 'איך נחלק את המגרש?', order: 0, classRole: 'challenge' }],
		introVideos: [{ id: 'v', title: '', url: 'https://youtu.be/abc' }],
		sideClaims: { a: 'כדורגל', b: 'משחקי קופסה' },
		settings: { ...base.settings, sideQuestion: 'מה אתם מעדיפים?' },
	};
};

describe('a plan that lacks things', () => {
	const state = planStateOf('משחק', needsSnapshot());

	it('lists every gap, in the order of the editor', () => {
		expect(state.applies).toBe(true);
		expect(state.ready).toBe(false);
		expect(state.lines.map((l) => l.key)).toEqual([
			'question',
			'sideQuestion',
			'sideAClaim',
			'sideBClaim',
			'video1',
		]);
		expect(state.missing).toBe(5);
	});

	it('names each gap by the label of its field', () => {
		expect(state.lines.map((l) => l.labelKey)).toEqual([
			'plan.challenge.title',
			'plan.details.side_question',
			'plan.details.claim_a',
			'plan.details.claim_b',
			'plan.gap.video1',
		]);
		for (const line of state.lines) expect(teacherHe[line.labelKey]).toBeTruthy();
	});

	it('sends each gap to the part of the editor its field lives in', () => {
		expect(state.lines.map((l) => l.part)).toEqual([
			'question',
			'sides',
			'sides',
			'sides',
			'question',
		]);
		const [question, , claimA] = state.lines;

		expect(gapHref('p1', 'g1', question)).toBe('/t/plans/p1/games/g1?focus=question');
		expect(gapHref('p1', 'g1', claimA)).toBe('/t/plans/p1/games/g1?focus=sides');
	});

	it('marks the parts that are missing something', () => {
		expect([...missingParts(state.lines)].sort()).toEqual(['question', 'sides']);
	});

	it('sends a missing name to the plan page, where it is renamed', () => {
		const [line] = gapLinesOf(['planName']);

		expect(line.part).toBeNull();
		expect(gapHref('p1', 'g1', line)).toBe('/t/plans/p1');
	});

	it('says how many steps are left', () => {
		expect(stateWords(state)).toBe(t('classPlan.missing_count', { n: 5 }));
		const one = planStateOf('משחק', {
			...filled(),
			introVideos: [],
		});

		expect(stateWords(one)).toBe(t('classPlan.missing_one'));
	});
});

describe('a plan with everything', () => {
	it('is ready to play and lists nothing', () => {
		const state = planStateOf('משחק', filled());

		expect(state.ready).toBe(true);
		expect(state.lines).toEqual([]);
		expect(stateWords(state)).toBe(t('classPlan.ready'));
	});

	it('needs its name too', () => {
		expect(planStateOf('  ', filled()).lines.map((l) => l.key)).toEqual(['planName']);
	});
});

describe("today's game", () => {
	it('has no state at all', () => {
		const state = planStateOf('משחק', emptySnapshot());

		expect(state.applies).toBe(false);
		expect(state.lines).toEqual([]);
	});
});
