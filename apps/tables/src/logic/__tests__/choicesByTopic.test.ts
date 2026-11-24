import { describe, expect, it } from 'vitest';
import {
	CHOICES_REFRESH_DEBOUNCE_MS,
	demandRows,
	hasAnyChoices,
	nextRefreshDelay,
	showsChoicesByTopic,
} from '@/logic/choicesByTopic';
import { makeSession, makeTopic } from '@/__tests__/fixtures';

const TOPICS = [makeTopic('b', 1), makeTopic('a', 0)];

describe('showsChoicesByTopic', () => {
	it('is for a mix with several topics', () => {
		expect(showsChoicesByTopic(makeSession({ mode: 'ranked' }), TOPICS)).toBe(true);
	});

	it('is hidden for a one-topic gathering', () => {
		const session = makeSession({
			mode: 'ranked',
			settings: { tableSize: 7, balanceTolerance: 0.3, topicCount: 'one' },
		});

		expect(showsChoicesByTopic(session, [makeTopic('a', 0)])).toBe(false);
	});

	it('is hidden for "sit where you like", which keeps its own topic counts', () => {
		expect(showsChoicesByTopic(makeSession({ mode: 'direct' }), TOPICS)).toBe(false);
	});
});

describe('demandRows', () => {
	it('lists the topics in setup order with their counts, zero for a topic the answer lacks', () => {
		const rows = demandRows(TOPICS, {
			topics: [{ topicId: 'b', ranked: [2, 1, 0], total: 3 }],
			noPreference: 0,
		});

		expect(rows.map((row) => row.topicId)).toEqual(['a', 'b']);
		expect(rows[0]).toMatchObject({ ranked: [0, 0, 0], total: 0 });
		expect(rows[1]).toMatchObject({ title: 'Topic b', ranked: [2, 1, 0], total: 3 });
	});

	it('leaves out a topic the host has since removed', () => {
		const rows = demandRows(TOPICS, {
			topics: [{ topicId: 'gone', ranked: [1, 0, 0], total: 1 }],
			noPreference: 0,
		});

		expect(rows.map((row) => row.topicId)).toEqual(['a', 'b']);
	});

	it('carries nothing that names a person', () => {
		const [row] = demandRows(TOPICS, { topics: [], noPreference: 0 });

		expect(Object.keys(row).sort()).toEqual(['ranked', 'title', 'topicId', 'total']);
	});
});

describe('hasAnyChoices', () => {
	it('is false until somebody ranked a topic', () => {
		expect(
			hasAnyChoices({ topics: [{ topicId: 'a', ranked: [0, 0, 0], total: 0 }], noPreference: 4 }),
		).toBe(false);
		expect(hasAnyChoices({ topics: [], noPreference: 0 })).toBe(false);
		expect(
			hasAnyChoices({ topics: [{ topicId: 'a', ranked: [1, 0, 0], total: 1 }], noPreference: 0 }),
		).toBe(true);
	});
});

describe('nextRefreshDelay', () => {
	it('asks at once the first time anyone has registered', () => {
		expect(nextRefreshDelay(null, 3)).toBe(0);
	});

	it('waits out the debounce when the counter moved', () => {
		expect(nextRefreshDelay(3, 4)).toBe(CHOICES_REFRESH_DEBOUNCE_MS);
		expect(nextRefreshDelay(0, 1)).toBe(CHOICES_REFRESH_DEBOUNCE_MS);
	});

	it('does not ask when the counter did not move or nobody registered', () => {
		expect(nextRefreshDelay(3, 3)).toBeNull();
		expect(nextRefreshDelay(null, 0)).toBeNull();
		expect(nextRefreshDelay(2, 0)).toBeNull();
	});
});
