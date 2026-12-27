import type { ClassNeed, ClassNeedsGame, NeedsResults } from '@freedi/shared-types';
import { groupName, groupOf } from './groups';
import { percent, wordsOf } from './proposalView';

/** Pure: the results as words. */

const JOINED = ' · ';

/** The groups' names on one line; a shared win has more than one. */
export function groupNames(game: Pick<ClassNeedsGame, 'groups'>, tableIds: readonly string[]) {
	return tableIds
		.flatMap((tableId) => groupOf(game, tableId) ?? [])
		.map(({ nameIndex }) => groupName(nameIndex))
		.join(JOINED);
}

export interface WinningChoice {
	tableId: string;
	text: string;
	/** How much of the class's needs it answers, by their importance: the number of the big screen. */
	percent: number;
	/** Ids of the needs it answers; absent when not checked, or in an older game. */
	answered?: string[];
}

/** What the class chose; empty without a comparison, or in a game older than `winners`. */
export function winningChoices({ results }: Pick<ClassNeedsGame, 'results'>): WinningChoice[] {
	return (results?.winners ?? []).map(({ tableId, body, answered }) => ({
		tableId,
		answered,
		text: wordsOf(body),
		percent: percent(results?.order.find((one) => one.tableId === tableId)?.cover ?? 0),
	}));
}

/** The needs whose champion this group is. */
export const needsWonBy = (
	{ needs }: Pick<ClassNeedsGame, 'needs'>,
	{ champions }: NeedsResults,
	tableId: string,
): ClassNeed[] => needs.filter(({ needId }) => champions[needId]?.includes(tableId));

/** What mattered most to the class; needs with the same points stay in their order. */
export const topNeeds = ({ needs }: Pick<ClassNeedsGame, 'needs'>, count: number): ClassNeed[] =>
	[...needs].sort((a, b) => (b.points ?? 0) - (a.points ?? 0)).slice(0, count);

export const talkNeedOf = (
	{ needs }: Pick<ClassNeedsGame, 'needs'>,
	{ talkNeedId }: NeedsResults,
): ClassNeed | undefined => needs.find(({ needId }) => needId === talkNeedId);
