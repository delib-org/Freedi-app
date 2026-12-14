import { impactTextKey, isShownEstimate } from '@freedi/shared-types';
import type { ImpactEstimate, ImpactEstimateSettings } from '@freedi/shared-types';

/**
 * The one rule of the impact estimate (docs/ia/join-class-impact-estimate.md 4):
 * does this viewer see the line of this proposal here? Every screen asks this
 * module; nothing else decides visibility. Pure: the live data comes from
 * impactEstimateStore.ts.
 */

/** Who is looking at the proposal. */
export type EstimateAudience = 'author' | 'classmate' | 'teacher';

/** What the screen draws in the line's place. */
export type EstimateView =
	/** The line: label, kind, the two sentences, "why?". */
	| { kind: 'line'; estimate: ImpactEstimate }
	/** The calculation failed: one quiet note, the teacher's console only. */
	| { kind: 'failed' }
	/** Nothing at all: no wrapper, no space. */
	| { kind: 'none' };

export interface EstimateRuleInput {
	audience: EstimateAudience;
	settings: ImpactEstimateSettings;
	estimate: ImpactEstimate | null | undefined;
	/** The proposal as it is now: an estimate of older words is never shown. */
	proposal: { text: string; hidden: boolean };
}

const NOTHING: EstimateView = { kind: 'none' };

function hasSentences(estimate: ImpactEstimate): boolean {
	return Boolean(estimate.linePersonal?.trim() || estimate.lineCollective?.trim());
}

export function estimateViewOf(input: EstimateRuleInput): EstimateView {
	const { audience, settings, estimate, proposal } = input;
	if (!settings.enabled || !estimate) return NOTHING;
	if (audience === 'classmate' && !settings.showToClassmates) return NOTHING;
	// A hidden proposal keeps its line only on the teacher's console.
	if (audience !== 'teacher' && proposal.hidden) return NOTHING;
	if (isShownEstimate(estimate, proposal.text)) {
		return hasSentences(estimate) ? { kind: 'line', estimate } : NOTHING;
	}
	const failedForThisText =
		estimate.status === 'failed' && estimate.textKey === impactTextKey(proposal.text);

	return audience === 'teacher' && failedForThisText ? { kind: 'failed' } : NOTHING;
}

/** A student is the author of their own proposal and a classmate of every other one. */
export function studentAudienceOf(creatorId: string, uid: string | null): EstimateAudience {
	return uid !== null && creatorId === uid ? 'author' : 'classmate';
}

/** What a page route shows (IA 7.3). `redirect` goes to the lesson's normal door, with no message. */
export type PageAccess = 'page' | 'gone' | 'loading' | 'redirect';

export interface StudentPageInput {
	/** The viewer is a student of this lesson, past the name gate, and the lesson is running. */
	member: boolean;
	settings: ImpactEstimateSettings;
	uid: string | null;
	/** The proposal, or null when the lesson has none with this id. */
	proposal: { creatorId: string; text: string; hidden: boolean } | null;
	proposalsLoaded: boolean;
	estimate: ImpactEstimate | null | undefined;
	estimatesLoaded: boolean;
}

export function studentEstimateAccess(input: StudentPageInput): PageAccess {
	const { settings, uid, proposal, estimate } = input;
	if (!input.member) return 'redirect';
	// The feature is off: nobody listens, so nobody can tell whose estimate this was.
	if (!settings.enabled) return 'gone';
	if (!input.proposalsLoaded || !input.estimatesLoaded) return 'loading';
	const authorId = proposal?.creatorId ?? estimate?.authorId;
	const isAuthor = uid !== null && authorId === uid;
	if (!isAuthor && !settings.showToClassmates) return 'redirect';
	if (!proposal) return 'gone';
	const view = estimateViewOf({
		audience: isAuthor ? 'author' : 'classmate',
		settings,
		estimate,
		proposal,
	});

	return view.kind === 'line' ? 'page' : 'gone';
}

export interface TeacherPageInput {
	settings: ImpactEstimateSettings;
	proposal: { text: string; hidden: boolean } | null;
	proposalsLoaded: boolean;
	estimate: ImpactEstimate | null | undefined;
	estimatesLoaded: boolean;
}

/** The teacher's page: her own lesson is checked by the route; here only "is there an estimate". */
export function teacherEstimateAccess(input: TeacherPageInput): Exclude<PageAccess, 'redirect'> {
	if (!input.settings.enabled) return 'gone';
	if (!input.proposalsLoaded || !input.estimatesLoaded) return 'loading';
	if (!input.proposal) return 'gone';
	const view = estimateViewOf({
		audience: 'teacher',
		settings: input.settings,
		estimate: input.estimate,
		proposal: input.proposal,
	});

	return view.kind === 'line' ? 'page' : 'gone';
}
