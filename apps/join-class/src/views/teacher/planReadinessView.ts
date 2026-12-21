import { READINESS_GAP_STEP, planReadiness } from '@freedi/shared-types';
import type { ClassGameSnapshot, ReadinessGapKey } from '@freedi/shared-types';
import { gamePathOf } from '@/lib/lessonLinks';
import type { PartId } from './planKinds';

/**
 * What a plan still lacks, in words and as links (planning IA 6, 7.3, 9): the gaps of the shared
 * `planReadiness` function, each with the label of its field and the part of the editor it
 * lives in. The state reads "מוכן לשחק" or "נשארו n צעדים"; nothing here is stored.
 */

export interface GapLine {
	key: ReadinessGapKey;
	/** The label of the field, the same words the editor shows over it. */
	labelKey: string;
	/** The part to open; null for the name, which is changed on the plan page. */
	part: PartId | null;
}

const GAP_LABEL: Record<ReadinessGapKey, string> = {
	planName: 'plan.gap.name',
	question: 'plan.challenge.title',
	sideQuestion: 'plan.details.side_question',
	sideAClaim: 'plan.details.claim_a',
	sideBClaim: 'plan.details.claim_b',
	video1: 'plan.gap.video1',
};

const STEP_PART: Record<string, PartId | null> = {
	head: null,
	question: 'question',
	sides: 'sides',
	video: 'question',
};

export function gapLinesOf(gaps: readonly ReadinessGapKey[]): GapLine[] {
	return gaps.map((key) => ({
		key,
		labelKey: GAP_LABEL[key],
		part: STEP_PART[READINESS_GAP_STEP[key]] ?? null,
	}));
}

/** Where a gap sends the teacher: the editor, opened on the part the field lives in. */
export function gapHref(planId: string, gameId: string, line: GapLine): string {
	const base = gamePathOf(planId, gameId);

	return line.part ? `${base}?focus=${line.part}` : `/t/plans/${planId}`;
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

/** The part of a gap the editor's index marks as missing. */
export function missingParts(lines: readonly GapLine[]): Set<PartId> {
	return new Set(lines.flatMap((line) => (line.part ? [line.part] : [])));
}
