import { TABLE_ASSIGNMENT_MAX_PREFERENCES } from '@freedi/shared-types';
import type { TablesChoicesResponse, TablesTopicDemand } from '@freedi/shared-types';

/**
 * Choices by topic (הבחירות לפי נושא): how many people ranked each topic 1st, 2nd and 3rd, and
 * how many ranked nothing. Counts only: the input is each person's ranked topic ids with no
 * identity attached, and nothing here can say who chose what. The host never sees that.
 */
export function aggregateChoices(
	topicIds: readonly string[],
	preferencesOfEveryone: readonly (readonly string[])[],
): TablesChoicesResponse {
	const demand = new Map<string, TablesTopicDemand>(
		topicIds.map((topicId) => [topicId, { topicId, ranked: [0, 0, 0], total: 0 }]),
	);
	let noPreference = 0;

	for (const preferences of preferencesOfEveryone) {
		const seen = new Set<string>();

		preferences.slice(0, TABLE_ASSIGNMENT_MAX_PREFERENCES).forEach((topicId, place) => {
			const topic = demand.get(topicId);

			// A topic that is gone, or one named twice, counts nothing.
			if (!topic || seen.has(topicId)) return;
			seen.add(topicId);
			topic.ranked[place] += 1;
			topic.total += 1;
		});
		if (seen.size === 0) noPreference += 1;
	}

	return { topics: [...demand.values()], noPreference };
}
