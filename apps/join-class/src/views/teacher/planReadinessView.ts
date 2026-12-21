import { planReadiness } from '@freedi/shared-types';
import type { ClassGameSnapshot, ReadinessGapKey } from '@freedi/shared-types';
import { gamePathOf, planPathOf } from '@/lib/lessonLinks';
import { stepOfGap } from './needsEditor/editorSteps';

/**
 * What a plan still lacks, in words and as links (planning IA 6, 7.3, 9): the gaps of the shared
 * `planReadiness` function, each with the label of its field and the way
 * to it. The state reads "מוכן לשחק" or "נשארו n צעדים"; nothing here is stored.
 */

export interface GapLine {
	key: ReadinessGapKey;
	/** The label of the field, the same words the editor shows over it. */
	labelKey: string;
}

const GAP_LABEL: Record<ReadinessGapKey, string> = {
	planName: 'plan.gap.name',
	question: 'plan.challenge.title',
	sideQuestion: 'plan.details.side_question',
	sideAClaim: 'plan.details.claim_a',
	sideBClaim: 'plan.details.claim_b',
	video1: 'plan.gap.video1',
};

export function gapLinesOf(gaps: readonly ReadinessGapKey[]): GapLine[] {
	return gaps.map((key) => ({ key, labelKey: GAP_LABEL[key] }));
}

/** Where a gap sends the teacher: its field in the editor, or the plan's page for the plan's name. */
export function gapHref(planId: string, gameId: string, { key }: GapLine): string {
	return stepOfGap(key) ? `${gamePathOf(planId, gameId)}?focus=${key}` : planPathOf(planId);
}

export interface PlanState {
	/** False for today's kind: it shows no state at all. */
	applies: boolean;
	ready: boolean;
	missing: number;
	lines: GapLine[];
}

/** The state of an activity: ready, or the gaps in the order of the editor. */
export function planStateOf(title: string, snapshot: ClassGameSnapshot): PlanState {
	const result = planReadiness({ title, snapshot });

	return {
		applies: result.applies,
		ready: result.ready,
		missing: result.gaps.length,
		lines: gapLinesOf(result.gaps),
	};
}
