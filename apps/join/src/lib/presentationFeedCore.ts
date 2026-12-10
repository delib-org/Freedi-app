import { Role, StatementType } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';

/** One line on the presentation wall: "question -> suggestion". View-only. */
export interface FeedItem {
	optionId: string;
	questionId: string;
	text: string;
	createdAt: number;
}

/** At most this many items are kept in memory and on the wall. */
export const FEED_CAP = 30;

/** Pace between two arrivals entering the wall (ms). */
export const ARRIVAL_PACE_MS = 1000;

/** The wall never falls further behind than this (ms) — older queued items are
 *  placed straight in, without their own entry animation. */
export const MAX_LAG_MS = 10000;

/** Same filters as `getVisibleOptions` / `getOrganizerSuggestions` in the
 *  store: a person's visible suggestion. Hidden, failed, AI-merged (cluster)
 *  and organizer suggestions are not shown on the wall. */
export function isFeedSuggestion(option: Statement): boolean {
	if (option.statementType !== StatementType.option) return false;
	if (option.hide === true) return false;
	if (option.joinStatus === 'failed') return false;
	if (option.isCluster === true) return false;
	if (option.creatorRole === Role.admin) return false;

	return true;
}

/** Collapse newlines and runs of whitespace so the text reads as one block. */
export function plainText(raw: string): string {
	return raw.replace(/\s+/g, ' ').trim();
}

export function toFeedItem(option: Statement, questionId: string): FeedItem {
	return {
		optionId: option.statementId,
		questionId,
		text: plainText(option.statement ?? ''),
		createdAt: option.createdAt ?? 0,
	};
}

/** Newest first; the id breaks ties so the order is stable between snapshots. */
export function compareFeedItems(a: FeedItem, b: FeedItem): number {
	if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;

	return a.optionId < b.optionId ? -1 : a.optionId > b.optionId ? 1 : 0;
}

/** Merge every question's current items into one newest-first list, capped. */
export function mergeFeed(
	perQuestion: Iterable<readonly FeedItem[]>,
	cap: number = FEED_CAP,
): FeedItem[] {
	const all: FeedItem[] = [];
	for (const items of perQuestion) all.push(...items);

	return all.sort(compareFeedItems).slice(0, cap);
}

/** Which question listeners to attach and which to drop. */
export function diffQuestionSet(
	current: ReadonlySet<string>,
	next: readonly string[],
): { added: string[]; removed: string[] } {
	const nextSet = new Set(next);

	return {
		added: [...nextSet].filter((id) => !current.has(id)),
		removed: [...current].filter((id) => !nextSet.has(id)),
	};
}

/** Order-independent signature of a question-id set, to memoise on. */
export function questionSignature(ids: readonly string[]): string {
	return [...ids].sort().join('|');
}

/** Per-question state that tells "already there" from "arriving". */
export interface QuestionFeedState {
	primed: boolean;
	/** Newest createdAt seen in the first snapshot (0 when it was empty). */
	watermark: number;
	known: Set<string>;
}

export function createQuestionFeedState(): QuestionFeedState {
	return { primed: false, watermark: 0, known: new Set() };
}

/** Feed one snapshot's items through the state. The first snapshot is all
 *  "already there". After that an item is an arrival only if it is unseen and
 *  newer than the watermark — an older item sliding into the `limit` window
 *  because a newer one was hidden is not an arrival. Mutates `state`. */
export function ingestSnapshot(
	state: QuestionFeedState,
	items: readonly FeedItem[],
): { arrivals: FeedItem[] } {
	const arrivals: FeedItem[] = [];
	// Judge every item against the watermark as it stood before this snapshot.
	const before = state.watermark;

	for (const item of items) {
		if (state.primed && !state.known.has(item.optionId) && item.createdAt > before) {
			arrivals.push(item);
		}
		state.known.add(item.optionId);
		if (item.createdAt > state.watermark) state.watermark = item.createdAt;
	}
	state.primed = true;

	return { arrivals: arrivals.sort((a, b) => a.createdAt - b.createdAt) };
}

/** Delay before the next queued arrival enters; a longer queue goes faster. */
export function arrivalDelayMs(queueLength: number): number {
	if (queueLength >= 8) return ARRIVAL_PACE_MS / 4;
	if (queueLength >= 4) return ARRIVAL_PACE_MS / 2;

	return ARRIVAL_PACE_MS;
}

/** How many of the oldest queued items go straight into place (no entry
 *  animation) so the whole queue drains within `maxLagMs`. */
export function catchUpCount(queueLength: number, maxLagMs: number = MAX_LAG_MS): number {
	let skip = 0;
	while (skip < queueLength) {
		let est = 0;
		for (let len = queueLength - skip; len > 0; len--) est += arrivalDelayMs(len);
		if (est <= maxLagMs) break;
		skip++;
	}

	return skip;
}
