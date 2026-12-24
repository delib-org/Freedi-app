import type { LucideIcon } from 'lucide-react';
import {
	CutoffBy,
	EvaluationUI,
	ResultsBy,
	SortType,
	RatingMode,
	evaluationType,
} from '@freedi/shared-types';
import type { RankBy } from '@/controllers/db/statements/setTopAnswersSettings';
import type { BallotScope } from '@/helpers/ballot';
import { CONCEPT_ICONS } from '@/view/components/icons/conceptIcons';

/**
 * The choices of Answer settings, with their i18n keys and icons. Names follow
 * the IA spec `docs/ia/main-admin-side-panel.md` §3; the same keys serve
 * Advanced settings, so a choice reads the same wherever a host meets it.
 */
export interface OptionSpec<T extends string> {
	value: T;
	/** i18n key of the visible name. */
	labelKey: string;
	icon: LucideIcon;
}

export const MODE_OPTIONS: ReadonlyArray<OptionSpec<EvaluationUI>> = [
	{ value: EvaluationUI.suggestions, labelKey: 'Rate ideas', icon: CONCEPT_ICONS.rateAnswers },
	{ value: EvaluationUI.voting, labelKey: 'Vote for one', icon: CONCEPT_ICONS.voteForOne },
];

/** Modes set in Advanced settings that this panel names but does not offer. */
export const OTHER_MODE_KEYS: Readonly<Partial<Record<EvaluationUI, string>>> = {
	[EvaluationUI.checkbox]: 'Approve',
	[EvaluationUI.clustering]: 'Group similar',
};

/** Rating scale choice id: `evaluationType` alone cannot tell the two range face sets apart. */
export type ScaleId =
	| 'agree-disagree'
	| 'reactions'
	| 'like-dislike'
	| 'single-like'
	| 'community-voice';

export interface ScaleOption extends OptionSpec<ScaleId> {
	type: evaluationType;
	/** Set only on the two `range` scales, whose face set is the choice. */
	ratingMode?: RatingMode;
	/** i18n key of the line under the scale when it is chosen; only where the name needs it. */
	effectKey?: string;
}

export const SCALE_OPTIONS: ReadonlyArray<ScaleOption> = [
	{
		value: 'agree-disagree',
		type: evaluationType.range,
		ratingMode: 'agree-disagree',
		labelKey: 'Agree - Disagree',
		icon: CONCEPT_ICONS.agreeDisagree,
		effectKey: '5 faces, from strongly against to strongly for (-1 to +1)',
	},
	{
		value: 'reactions',
		type: evaluationType.range,
		ratingMode: 'reactions',
		labelKey: 'Emoji reactions',
		icon: CONCEPT_ICONS.emojiReactions,
		effectKey: 'Five positive steps from 0 to 1 — no disagree',
	},
	{
		value: 'like-dislike',
		type: evaluationType.likeDislike,
		labelKey: 'Thumbs up or down',
		icon: CONCEPT_ICONS.thumbs,
	},
	{
		value: 'single-like',
		type: evaluationType.singleLike,
		labelKey: 'Likes only',
		icon: CONCEPT_ICONS.likes,
	},
	{
		value: 'community-voice',
		type: evaluationType.communityVoice,
		labelKey: 'Community Voice',
		icon: CONCEPT_ICONS.communityVoice,
		effectKey: 'Respectful 4-level resonance scale',
	},
];

/** Which scale choice a question's two fields amount to. */
export function getScaleId(
	type: evaluationType | undefined,
	ratingMode: RatingMode | undefined,
): ScaleId {
	switch (type ?? evaluationType.range) {
		case evaluationType.likeDislike:
			return 'like-dislike';
		case evaluationType.singleLike:
			return 'single-like';
		case evaluationType.communityVoice:
			return 'community-voice';
		default:
			return ratingMode === 'reactions' ? 'reactions' : 'agree-disagree';
	}
}

export const BALLOT_ICONS: Readonly<Record<BallotScope, LucideIcon>> = {
	all: CONCEPT_ICONS.allAnswers,
	top: CONCEPT_ICONS.topAnswers,
	positivelyEvaluated: CONCEPT_ICONS.ratedPositively,
};

export const ORDER_OPTIONS: ReadonlyArray<OptionSpec<RankBy>> = [
	{ value: SortType.accepted, labelKey: 'By agreement', icon: CONCEPT_ICONS.agreement },
	{
		value: SortType.averageEvaluation,
		labelKey: 'By average rating',
		icon: CONCEPT_ICONS.averageRating,
	},
	{ value: SortType.random, labelKey: 'Random', icon: CONCEPT_ICONS.random },
	{ value: SortType.newest, labelKey: 'Newest first', icon: CONCEPT_ICONS.newest },
	{ value: 'manual', labelKey: "Host's order", icon: CONCEPT_ICONS.hostsOrder },
];

/** Orders set elsewhere (Advanced settings) that this panel names but does not offer. */
export const OTHER_ORDER_KEYS: Readonly<Partial<Record<SortType, string>>> = {
	[SortType.mostUpdated]: 'Most updated',
	[SortType.mostJoined]: 'Most joined',
	[SortType.backendOrder]: 'answerSettings.backendOrder',
};

export const METRIC_OPTIONS: ReadonlyArray<OptionSpec<ResultsBy>> = [
	{ value: ResultsBy.consensus, labelKey: 'Agreement score', icon: CONCEPT_ICONS.agreement },
	{ value: ResultsBy.mostLiked, labelKey: 'Most liked', icon: CONCEPT_ICONS.likes },
	{
		value: ResultsBy.averageLikesDislikes,
		labelKey: 'Liked minus disliked',
		icon: CONCEPT_ICONS.likedMinusDisliked,
	},
];

export const CUTOFF_OPTIONS: ReadonlyArray<OptionSpec<CutoffBy>> = [
	{ value: CutoffBy.topOptions, labelKey: 'The top few', icon: CONCEPT_ICONS.setNumber },
	{ value: CutoffBy.aboveThreshold, labelKey: 'Above a score', icon: CONCEPT_ICONS.aboveScore },
];
