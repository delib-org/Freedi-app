import type {
	TableAssignment,
	TableAssignmentTopic,
	TablesChoicesResponse,
} from '@freedi/shared-types';
import { isOneTopic } from '@/logic/steps';

/**
 * How long the host's "Choices by topic" waits after the registered counter moves before it
 * asks again, so a crowd registering at once costs one read of the answers, not one per person.
 */
export const CHOICES_REFRESH_DEBOUNCE_MS = 1500;

/** One topic's line: counts only, in the order the host set the topics up. */
export interface DemandRow {
	topicId: string;
	title: string;
	/** People who put the topic 1st, 2nd and 3rd. */
	ranked: readonly [number, number, number];
	/** Everyone who ranked it at all. */
	total: number;
}

/**
 * "Choices by topic" belongs to a mix with several topics. A one-topic gathering has nothing to
 * choose between, and "sit where you like" already shows how many chose each topic.
 */
export function showsChoicesByTopic(
	session: Pick<TableAssignment, 'mode' | 'settings'>,
	topics: readonly TableAssignmentTopic[],
): boolean {
	return session.mode === 'ranked' && !isOneTopic(session) && topics.length > 1;
}

/** The rows for the topics as they are now: a topic the answer lacks counts zero, a gone one is left out. */
export function demandRows(
	topics: readonly TableAssignmentTopic[],
	response: TablesChoicesResponse,
): DemandRow[] {
	const byTopic = new Map(response.topics.map((demand) => [demand.topicId, demand]));

	return [...topics]
		.sort((a, b) => a.order - b.order || a.topicId.localeCompare(b.topicId))
		.map((topic) => {
			const demand = byTopic.get(topic.topicId);

			return {
				topicId: topic.topicId,
				title: topic.title,
				ranked: demand?.ranked ?? [0, 0, 0],
				total: demand?.total ?? 0,
			};
		});
}

/** False while nobody has ranked a topic yet: the panel says so instead of showing a table of zeros. */
export function hasAnyChoices(response: TablesChoicesResponse): boolean {
	return response.topics.some((demand) => demand.total > 0);
}

/**
 * When to ask for fresh counts after the registered counter reads `current`: right away the
 * first time it shows anyone, after the debounce when it changed, never when it did not move
 * or nobody has registered (the panel then shows the way in, not an empty table).
 */
export function nextRefreshDelay(previous: number | null, current: number): number | null {
	if (current <= 0 || previous === current) return null;

	return previous === null ? 0 : CHOICES_REFRESH_DEBOUNCE_MS;
}
