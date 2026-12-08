import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { functionConfig } from '@freedi/shared-types';
import type {
	TableAssignment,
	TableAssignmentParticipant,
	TableAssignmentTopic,
	TablesChoicesRequest,
	TablesChoicesResponse,
} from '@freedi/shared-types';
import { db } from '../db';
import { seatingPool } from './arrival';
import { aggregateChoices } from './choicesByTopic';
import { MIN_REGISTRANTS_FOR_PREVIEW } from './constants';
import {
	actorFrom,
	assertHost,
	participantsQuery,
	requireId,
	sessionRef,
	sortTopics,
	topicsQuery,
} from './tablesAccess';
import { TablesError, toHttpsError } from './tablesErrors';

/**
 * `tablesChoices` (host): "Choices by topic", the count of people who ranked each topic
 * 1st / 2nd / 3rd and the count who ranked nothing. Aggregates only: no uid, name or
 * per-person answer leaves this function, and nothing is stored (not on topics, the roster
 * or runs). "Sit where you like" is refused: it keeps the `chosenCount` on its topics.
 * With fewer than MIN_REGISTRANTS_FOR_PREVIEW people registered a count would point at one
 * person's choice, so no number is returned at all.
 */
export async function choicesByTopic(
	firestore: Firestore,
	uid: string,
	req: TablesChoicesRequest,
): Promise<TablesChoicesResponse> {
	const sessionId = requireId(req?.sessionId, 'sessionId');
	const sessionSnap = await sessionRef(firestore, sessionId).get();

	if (!sessionSnap.exists) throw new TablesError('not-found', 'Session not found');
	const session = sessionSnap.data() as TableAssignment;

	assertHost(session, uid);
	if (session.mode !== 'ranked') {
		throw new TablesError(
			'failed-precondition',
			'Choices by topic is for a mix; a free-seating session counts its topics',
		);
	}
	const [topics, everyone] = await Promise.all([
		topicsQuery(firestore, sessionId).get(),
		participantsQuery(firestore, sessionId).get(),
	]);

	// The demand of the people who will be seated: those who arrived, once arrival opened.
	const participants = seatingPool(
		session,
		everyone.docs.map((doc) => doc.data() as TableAssignmentParticipant),
	);

	if (participants.length < MIN_REGISTRANTS_FOR_PREVIEW) {
		return { belowThreshold: true, minRegistrants: MIN_REGISTRANTS_FOR_PREVIEW };
	}

	return aggregateChoices(
		sortTopics(topics.docs.map((doc) => doc.data() as TableAssignmentTopic)).map(
			(topic) => topic.topicId,
		),
		participants.map((participant) => participant.preferences ?? []),
	);
}

export const tablesChoices = onCall(
	{ region: functionConfig.region, memory: '512MiB' },
	async (request: CallableRequest<TablesChoicesRequest>): Promise<TablesChoicesResponse> => {
		let uid: string | undefined;
		try {
			uid = actorFrom(request).uid;

			return await choicesByTopic(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'tableAssignment.tablesChoices',
				userId: uid,
				metadata: { sessionId: request.data?.sessionId },
			});
		}
	},
);
