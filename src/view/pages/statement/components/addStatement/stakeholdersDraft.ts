import { parseStakeholderCount } from '@/helpers/stakeholderCountInput';

/**
 * The stakeholders block of the creation sheets, as plain state
 * (docs/ia/main-group-size-and-phrasing-help.md, A2-A6).
 * Nothing above has a number: two choices, none preselected (`choice`).
 * Something above has one: inherit, or override for this question (`isOverride`).
 */
export type StakeholdersChoice = 'known' | 'open' | null;

export interface StakeholdersDraft {
	choice: StakeholdersChoice;
	isOverride: boolean;
	countText: string;
}

export const EMPTY_STAKEHOLDERS_DRAFT: StakeholdersDraft = {
	choice: null,
	isOverride: false,
	countText: '',
};

/** Tapping the chosen option again clears it: the block is optional. */
export function toggleChoice(
	draft: StakeholdersDraft,
	choice: Exclude<StakeholdersChoice, null>,
): StakeholdersDraft {
	return { ...draft, choice: draft.choice === choice ? null : choice };
}

/**
 * "Change for this question" opens the field with the inherited value, unless
 * the person already typed a number (A5: a typed number survives a space change).
 */
export function setOverride(
	draft: StakeholdersDraft,
	isOverride: boolean,
	inheritedCount: number | undefined,
): StakeholdersDraft {
	const prefill = inheritedCount === undefined ? '' : String(inheritedCount);
	const countText = isOverride && !draft.countText.trim() ? prefill : draft.countText;

	return { ...draft, isOverride, countText };
}

/**
 * The number to write with the new statement, or undefined to write nothing
 * (it inherits, or the population is open).
 */
export function stakeholderCountToStore(
	draft: StakeholdersDraft,
	inheritedCount: number | undefined,
): number | undefined {
	const isTyping = inheritedCount === undefined ? draft.choice === 'known' : draft.isOverride;

	return isTyping ? parseStakeholderCount(draft.countText) : undefined;
}
