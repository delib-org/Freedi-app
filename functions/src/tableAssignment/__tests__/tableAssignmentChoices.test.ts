import { FakeFirestore } from '../../classroom/__tests__/fakeFirestore';
import { aggregateChoices } from '../choicesByTopic';
import { MIN_REGISTRANTS_FOR_PREVIEW } from '../constants';
import { choicesByTopic } from '../fn_tablesChoices';
import {
	HOST,
	SID,
	expectRefusal,
	seedRegistration,
	seedSession,
	seedTopics,
} from './tablesTestKit';

describe('aggregateChoices', () => {
	it('counts who ranked each topic 1st, 2nd and 3rd, and the total', () => {
		const result = aggregateChoices(
			['a', 'b', 'c'],
			[['a', 'b', 'c'], ['a', 'c'], ['b'], ['c', 'a']],
		);

		expect(result.topics).toEqual([
			{ topicId: 'a', ranked: [2, 1, 0], total: 3 },
			{ topicId: 'b', ranked: [1, 1, 0], total: 2 },
			{ topicId: 'c', ranked: [1, 1, 1], total: 3 },
		]);
		expect(result.noPreference).toBe(0);
	});

	it('counts people who ranked nothing, and keeps topics nobody ranked', () => {
		const result = aggregateChoices(['a', 'b'], [[], ['a'], []]);

		expect(result.noPreference).toBe(2);
		expect(result.topics).toEqual([
			{ topicId: 'a', ranked: [1, 0, 0], total: 1 },
			{ topicId: 'b', ranked: [0, 0, 0], total: 0 },
		]);
	});

	it('is all zeros with nobody registered', () => {
		expect(aggregateChoices(['a'], [])).toEqual({
			topics: [{ topicId: 'a', ranked: [0, 0, 0], total: 0 }],
			noPreference: 0,
		});
		expect(aggregateChoices([], [])).toEqual({ topics: [], noPreference: 0 });
	});

	it('ignores a topic that is gone and a topic named twice, and counts a person with only those as ranking nothing', () => {
		const result = aggregateChoices(['a'], [['gone'], ['a', 'a'], ['gone', 'a']]);

		expect(result.topics).toEqual([{ topicId: 'a', ranked: [1, 1, 0], total: 2 }]);
		expect(result.noPreference).toBe(1);
	});

	it('holds only counts: nothing in the answer can identify a person', () => {
		const result = aggregateChoices(['a'], [['a']]);

		expect(Object.keys(result).sort()).toEqual(['noPreference', 'topics']);
		expect(Object.keys(result.topics[0]).sort()).toEqual(['ranked', 'topicId', 'total']);
	});
});

describe('tablesChoices', () => {
	function seeded(
		mode: 'ranked' | 'direct' = 'ranked',
		registered: number = MIN_REGISTRANTS_FOR_PREVIEW,
	): FakeFirestore {
		const fake = new FakeFirestore();

		seedSession(fake, { mode });
		seedTopics(fake, ['a', 'b']);
		seedRegistration(fake, 'u1', { preferences: ['b', 'a'] });
		seedRegistration(fake, 'u2', { preferences: ['b'] });
		seedRegistration(fake, 'u3');
		for (let extra = 4; extra <= registered; extra++) seedRegistration(fake, `u${extra}`);

		return fake;
	}

	it('gives the host the counts, never a uid or a name', async () => {
		const result = await choicesByTopic(seeded().asFirestore(), HOST, { sessionId: SID });

		expect(result).toEqual({
			topics: [
				{ topicId: 'a', ranked: [0, 1, 0], total: 1 },
				{ topicId: 'b', ranked: [2, 0, 0], total: 2 },
			],
			noPreference: 3,
		});
		expect(JSON.stringify(result)).not.toMatch(/u1|u2|u3|Name/);
	});

	it('gives no number at all one registrant short of the preview threshold', async () => {
		const result = await choicesByTopic(
			seeded('ranked', MIN_REGISTRANTS_FOR_PREVIEW - 1).asFirestore(),
			HOST,
			{ sessionId: SID },
		);

		expect(result).toEqual({
			belowThreshold: true,
			minRegistrants: MIN_REGISTRANTS_FOR_PREVIEW,
		});
		expect(result).not.toHaveProperty('topics');
		expect(result).not.toHaveProperty('noPreference');
	});

	it('gives the counts at exactly the threshold', async () => {
		const result = await choicesByTopic(
			seeded('ranked', MIN_REGISTRANTS_FOR_PREVIEW).asFirestore(),
			HOST,
			{ sessionId: SID },
		);

		expect(result).toHaveProperty('topics');
	});

	it('refuses anyone who is not the host', async () => {
		await expectRefusal(
			choicesByTopic(seeded().asFirestore(), 'u1', { sessionId: SID }),
			'permission-denied',
		);
		await expectRefusal(
			choicesByTopic(seeded().asFirestore(), 'stranger', { sessionId: SID }),
			'permission-denied',
		);
	});

	it('refuses a missing session and a request with no id', async () => {
		await expectRefusal(
			choicesByTopic(new FakeFirestore().asFirestore(), HOST, { sessionId: SID }),
			'not-found',
		);
		await expectRefusal(
			choicesByTopic(seeded().asFirestore(), HOST, { sessionId: '' }),
			'invalid-argument',
		);
	});

	it('refuses a free-seating session, which counts its topics on their own', async () => {
		await expectRefusal(
			choicesByTopic(seeded('direct').asFirestore(), HOST, { sessionId: SID }),
			'failed-precondition',
		);
	});

	it('writes nothing', async () => {
		const fake = seeded();
		const before = JSON.stringify(fake.read(`tableAssignments/${SID}`));

		await choicesByTopic(fake.asFirestore(), HOST, { sessionId: SID });

		expect(JSON.stringify(fake.read(`tableAssignments/${SID}`))).toBe(before);
		expect(fake.read('tableAssignmentTopics/a')).not.toHaveProperty('chosenCount');
	});
});
