import type { ClassGameSnapshot } from '../classPlanModel';
import { CLASS_GAME_KIND } from './gamePlan';
import { guidingQuestionsOf, questionRoundsOf } from './guiding';

/**
 * Needs game: what a plan still lacks before a game can start (planning IA 2.2, 7.1, A7).
 * One function for the editor's "נשארו n צעדים" and for `classStartLesson`'s refusal.
 * Computed, never stored. Today's kind has no required field here: nothing changes for it.
 */

/** Stable keys of the gaps, in the order of the editor's steps. */
export const READINESS_GAP = {
	planName: 'planName',
	question: 'question',
	sideQuestion: 'sideQuestion',
	sideAClaim: 'sideAClaim',
	sideBClaim: 'sideBClaim',
	video1: 'video1',
	guidingQuestions: 'guidingQuestions',
} as const;
export type ReadinessGapKey = (typeof READINESS_GAP)[keyof typeof READINESS_GAP];

/** The editor step each gap lives in, so the gap can link to it. The name is typed at creation (head). */
export const READINESS_GAP_STEP: Record<ReadinessGapKey, string> = {
	planName: 'head',
	question: 'question',
	sideQuestion: 'sides',
	sideAClaim: 'sides',
	sideBClaim: 'sides',
	video1: 'video',
	guidingQuestions: 'questions',
};

/** Fields of kind A that the game cannot start without (brief D2, D28; planning IA A4). */
export const NEEDS_READINESS_ORDER: readonly ReadinessGapKey[] = [
	READINESS_GAP.planName,
	READINESS_GAP.question,
	READINESS_GAP.sideQuestion,
	READINESS_GAP.sideAClaim,
	READINESS_GAP.sideBClaim,
	READINESS_GAP.video1,
	READINESS_GAP.guidingQuestions,
];

export interface ReadinessInput {
	/** The plan's name (`ClassPlan.title`). */
	title: string;
	snapshot: Pick<ClassGameSnapshot, 'questions' | 'introVideos' | 'sideClaims' | 'settings'>;
}

export interface PlanReadiness {
	/** False for today's kind: no gap is ever reported for it. */
	applies: boolean;
	ready: boolean;
	/** Missing fields, in the editor's order. */
	gaps: ReadinessGapKey[];
}

const filled = (value: string | undefined): boolean =>
	typeof value === 'string' && value.trim() !== '';

/** Every round has a question to talk about: students may write one, or the teacher wrote enough. */
function hasQuestionForEachRound(snapshot: ReadinessInput['snapshot']): boolean {
	const rounds = questionRoundsOf(snapshot.settings);

	return (
		rounds === 0 ||
		snapshot.settings.allowOwnQuestions !== false ||
		guidingQuestionsOf(snapshot).length >= rounds
	);
}

export function planReadiness(input: ReadinessInput): PlanReadiness {
	const { snapshot } = input;
	if (snapshot.settings.classGameKind !== CLASS_GAME_KIND.needs) {
		return { applies: false, ready: true, gaps: [] };
	}
	const present: Record<ReadinessGapKey, boolean> = {
		planName: filled(input.title),
		question: snapshot.questions.some((q) => q.classRole === 'challenge' && filled(q.text)),
		sideQuestion: filled(snapshot.settings.sideQuestion),
		sideAClaim: filled(snapshot.sideClaims?.a),
		sideBClaim: filled(snapshot.sideClaims?.b),
		video1: filled(snapshot.introVideos[0]?.url),
		guidingQuestions: hasQuestionForEachRound(snapshot),
	};
	const gaps = NEEDS_READINESS_ORDER.filter((key) => !present[key]);

	return { applies: true, ready: gaps.length === 0, gaps };
}
