import { CONCEPT_ICONS } from '@/view/components/icons/conceptIcons';
import type { MapFilterChoice } from './mapFilter';

/** Icon of each map filter choice: the same concept icons as Answer settings. */
export const FILTER_ICONS = {
	none: CONCEPT_ICONS.allAnswers,
	top: CONCEPT_ICONS.topAnswers,
	consensus: CONCEPT_ICONS.agreement,
	average: CONCEPT_ICONS.averageRating,
} as const satisfies Record<MapFilterChoice, unknown>;

/** i18n key of each filter choice; shared with Advanced settings. */
export const FILTER_LABEL_KEYS = {
	none: 'None',
	top: 'Top answers',
	consensus: 'Agreement score',
	average: 'Average rating',
} as const satisfies Record<MapFilterChoice, string>;
