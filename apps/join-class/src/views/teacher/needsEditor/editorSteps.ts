import { READINESS_GAP, READINESS_GAP_STEP } from '@freedi/shared-types';
import type { ReadinessGapKey } from '@freedi/shared-types';

/**
 * The five steps of planning a needs game (planning IA 7.1, board 4), one question per screen, and
 * where each missing thing lives among them. Pure.
 */

export const EDITOR_STEPS = ['question', 'sides', 'video', 'questions', 'times'] as const;
export type EditorStep = (typeof EDITOR_STEPS)[number];

/** Where a link sends the teacher: a step, and the field to type in when it names one. */
export interface EditorTarget {
	step: EditorStep;
	field: ReadinessGapKey | null;
}

/** Links written before the four steps, by the part of the page they named. */
const OLD_TARGETS: Record<string, EditorTarget> = {
	challenge: { step: 'question', field: 'question' },
	intro: { step: 'video', field: 'video1' },
	rules: { step: 'times', field: null },
	steps: { step: 'times', field: null },
	look: { step: 'times', field: null },
};

export function isEditorStep(value: string): value is EditorStep {
	return (EDITOR_STEPS as readonly string[]).includes(value);
}

/** The step a missing thing is filled in; null for the plan's name, which is changed on its page. */
export function stepOfGap(gap: ReadinessGapKey): EditorStep | null {
	const step = READINESS_GAP_STEP[gap];

	return isEditorStep(step) ? step : null;
}

function isGap(value: string): value is ReadinessGapKey {
	return (Object.values(READINESS_GAP) as string[]).includes(value);
}

/** What `?focus=` asks for: a missing thing by its key, a step by its name, or an older name. */
export function targetOf(focus: string): EditorTarget | null {
	if (isGap(focus)) {
		const step = stepOfGap(focus);

		return step ? { step, field: focus } : null;
	}
	if (isEditorStep(focus)) return { step: focus, field: null };

	return OLD_TARGETS[focus] ?? null;
}

/** The steps that still lack something. */
export function stepsMissing(gaps: readonly ReadinessGapKey[]): Set<EditorStep> {
	return new Set(gaps.flatMap((gap) => stepOfGap(gap) ?? []));
}

/** Where the editor opens when no link names a place: the first thing left to do. */
export function firstStep(gaps: readonly ReadinessGapKey[]): EditorStep {
	const missing = stepsMissing(gaps);

	return EDITOR_STEPS.find((step) => missing.has(step)) ?? EDITOR_STEPS[0];
}

/** The step before or after; null past either end. */
export function stepBeside(step: EditorStep, by: 1 | -1): EditorStep | null {
	return EDITOR_STEPS[EDITOR_STEPS.indexOf(step) + by] ?? null;
}
