import { describe, it, expect } from 'vitest';
import { Role, StatementType } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import {
	ARRIVAL_PACE_MS,
	FEED_CAP,
	MAX_LAG_MS,
	arrivalDelayMs,
	catchUpCount,
	compareFeedItems,
	createQuestionFeedState,
	diffQuestionSet,
	ingestSnapshot,
	isFeedSuggestion,
	mergeFeed,
	plainText,
	questionSignature,
	toFeedItem,
} from '../presentationFeedCore';
import type { FeedItem } from '../presentationFeedCore';

function option(over: Partial<Statement> = {}): Statement {
	return {
		statementId: 'o1',
		statement: 'An idea',
		statementType: StatementType.option,
		createdAt: 100,
		...over,
	} as unknown as Statement;
}

function item(id: string, createdAt: number, questionId = 'q1'): FeedItem {
	return { optionId: id, questionId, text: id, createdAt };
}

describe('isFeedSuggestion', () => {
	it('accepts a plain option', () => {
		expect(isFeedSuggestion(option())).toBe(true);
	});

	it.each([
		['hidden', { hide: true }],
		['failed', { joinStatus: 'failed' as const }],
		['cluster', { isCluster: true }],
		['organizer', { creatorRole: Role.admin }],
		['not an option', { statementType: StatementType.question }],
	])('rejects %s', (_name, over) => {
		expect(isFeedSuggestion(option(over))).toBe(false);
	});
});

describe('toFeedItem / plainText', () => {
	it('collapses whitespace and newlines', () => {
		expect(plainText('  a\n\n b   c ')).toBe('a b c');
		expect(toFeedItem(option({ statement: 'x\ny' }), 'q9')).toEqual({
			optionId: 'o1',
			questionId: 'q9',
			text: 'x y',
			createdAt: 100,
		});
	});
});

describe('mergeFeed', () => {
	it('sorts newest first across questions and breaks ties by id', () => {
		const merged = mergeFeed([[item('a', 10), item('c', 30)], [item('b', 30, 'q2')]]);
		expect(merged.map((i) => i.optionId)).toEqual(['b', 'c', 'a']);
		expect(compareFeedItems(item('a', 1), item('b', 1))).toBeLessThan(0);
	});

	it('caps the list', () => {
		const many = Array.from({ length: FEED_CAP + 5 }, (_, i) => item(`i${i}`, i));
		const merged = mergeFeed([many]);
		expect(merged).toHaveLength(FEED_CAP);
		expect(merged[0].createdAt).toBe(FEED_CAP + 4);
	});
});

describe('diffQuestionSet / questionSignature', () => {
	it('reports added and removed ids', () => {
		expect(diffQuestionSet(new Set(['a', 'b']), ['b', 'c'])).toEqual({
			added: ['c'],
			removed: ['a'],
		});
	});

	it('signature ignores order', () => {
		expect(questionSignature(['b', 'a'])).toBe(questionSignature(['a', 'b']));
	});
});

describe('ingestSnapshot', () => {
	it('treats the whole first snapshot as already there', () => {
		const state = createQuestionFeedState();
		expect(ingestSnapshot(state, [item('a', 10), item('b', 20)]).arrivals).toEqual([]);
	});

	it('reports a newer unseen item as an arrival, once', () => {
		const state = createQuestionFeedState();
		ingestSnapshot(state, [item('a', 10)]);
		const next = ingestSnapshot(state, [item('c', 30), item('a', 10)]);
		expect(next.arrivals.map((i) => i.optionId)).toEqual(['c']);
		expect(ingestSnapshot(state, [item('c', 30), item('a', 10)]).arrivals).toEqual([]);
	});

	it('an older item sliding into the window is not an arrival', () => {
		const state = createQuestionFeedState();
		ingestSnapshot(state, [item('new', 50), item('mid', 30)]);
		// "new" was hidden; the older "old" enters the limit window.
		expect(ingestSnapshot(state, [item('mid', 30), item('old', 5)]).arrivals).toEqual([]);
	});

	it('after an empty first snapshot every later item is an arrival, oldest first', () => {
		const state = createQuestionFeedState();
		ingestSnapshot(state, []);
		const { arrivals } = ingestSnapshot(state, [item('b', 20), item('a', 10)]);
		expect(arrivals.map((i) => i.optionId)).toEqual(['a', 'b']);
	});
});

describe('arrival queue pacing', () => {
	it('speeds up as the queue grows', () => {
		expect(arrivalDelayMs(1)).toBe(ARRIVAL_PACE_MS);
		expect(arrivalDelayMs(4)).toBeLessThan(arrivalDelayMs(3));
		expect(arrivalDelayMs(8)).toBeLessThan(arrivalDelayMs(4));
	});

	it('does not skip anything for a short queue', () => {
		expect(catchUpCount(0)).toBe(0);
		expect(catchUpCount(5)).toBe(0);
	});

	it('skips the oldest items so a long queue drains within the lag limit', () => {
		const skip = catchUpCount(60);
		expect(skip).toBeGreaterThan(0);

		let est = 0;
		for (let len = 60 - skip; len > 0; len--) est += arrivalDelayMs(len);
		expect(est).toBeLessThanOrEqual(MAX_LAG_MS);
	});
});
