import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import {
	TABLE_ASSIGNMENT_MAX_PREFERENCES,
	functionConfig,
	isTableAssignmentSplitByTopic,
	tableAssignmentParticipantId,
} from '@freedi/shared-types';
import type {
	TableAssignmentParticipant,
	TablesSavePreferencesRequest,
	TablesSavePreferencesResponse,
} from '@freedi/shared-types';
import { db } from '../db';
import { arrivesBySaving, withArrival } from './arrival';
import { planSplitLatecomerSeat } from './directClose';
import { isUnseatedLatecomer } from './publishedSeating';
import { rosterEntryFrom } from './roster';
import {
	actorFrom,
	participantRef,
	readSession,
	requireId,
	rosterRef,
	topicsQuery,
} from './tablesAccess';
import { TablesError, toHttpsError } from './tablesErrors';
import { moveTopicChoice } from './topicCounts';
import { parsePosition, withoutUndefined } from './validation';

function parsePreferenceList(value: unknown): string[] {
	if (!Array.isArray(value) || value.length > TABLE_ASSIGNMENT_MAX_PREFERENCES) {
		throw new TablesError(
			'invalid-argument',
			`preferences must be a list of at most ${TABLE_ASSIGNMENT_MAX_PREFERENCES} topic ids`,
		);
	}
	const ids = value.map((v) => requireId(v, 'preference'));
	if (new Set(ids).size !== ids.length) {
		throw new TablesError('invalid-argument', 'preferences must be distinct');
	}

	return ids;
}

/**
 * `tablesSavePreferences` (the participant themself): up to three distinct
 * topic ids of this session, best first, plus an optional position on one of
 * the five stops.
 * The call replaces both: leaving `position` out means "not specified" (never
 * the middle). Allowed while registration is open, and after publishing only for
 * someone the published run does not seat (a latecomer); a seated person's table
 * is fixed, so the call is refused for them.
 *
 * In a splitByTopic session the list is one topic at most (the topic chosen in
 * "sit where you like"), the topics' counts follow the choice, and a latecomer
 * is seated at once at the emptiest table of their topic with a free seat.
 */
export async function savePreferences(
	firestore: Firestore,
	uid: string,
	req: TablesSavePreferencesRequest,
	now: number = Date.now(),
): Promise<TablesSavePreferencesResponse> {
	const sessionId = requireId(req?.sessionId, 'sessionId');
	const preferences = parsePreferenceList(req.preferences);
	const position = parsePosition(req.position);
	const id = tableAssignmentParticipantId(sessionId, uid);
	const ref = participantRef(firestore, id);

	return firestore.runTransaction(async (tx) => {
		const session = await readSession(tx, firestore, sessionId);
		const open = session.status === 'registrationOpen';
		if (!open && !(await isUnseatedLatecomer(tx, firestore, session, uid))) {
			throw new TablesError(
				'failed-precondition',
				'Registration is not open',
				'registration-closed',
			);
		}
		const [snap, topics] = await Promise.all([
			tx.get(ref),
			tx.get(topicsQuery(firestore, sessionId)),
		]);
		if (!snap.exists) {
			throw new TablesError('failed-precondition', 'Register before choosing');
		}
		const topicIds = new Set(topics.docs.map((d) => d.id));
		if (!preferences.every((id) => topicIds.has(id))) {
			throw new TablesError('invalid-argument', 'A preference is not a topic of this session');
		}
		const split = isTableAssignmentSplitByTopic(session);
		if (split && preferences.length > 1) {
			throw new TablesError('invalid-argument', 'Choose one topic', 'split-by-topic');
		}
		const seat =
			split && !open
				? await planSplitLatecomerSeat(tx, firestore, session, uid, preferences[0])
				: undefined;

		// ---- writes (all reads are done) ----
		// Build from the stored doc, dropping its old position: the call replaces it.
		const stored = { ...(snap.data() as TableAssignmentParticipant) };
		delete stored.position;
		moveTopicChoice(tx, firestore, session, stored.preferences[0], preferences[0]);
		seat?.write();
		const saved: TableAssignmentParticipant = withoutUndefined({
			...stored,
			preferences,
			position,
		});
		// Any save while arrival is open, or by a latecomer, counts as arriving.
		const participant = arrivesBySaving(session) ? withArrival(saved, now) : saved;
		tx.set(ref, participant);
		tx.set(rosterRef(firestore, id), rosterEntryFrom(participant));

		return seat ? { participant, tableIndex: seat.tableIndex } : { participant };
	});
}

export const tablesSavePreferences = onCall(
	{ region: functionConfig.region, memory: '512MiB' },
	async (
		request: CallableRequest<TablesSavePreferencesRequest>,
	): Promise<TablesSavePreferencesResponse> => {
		let uid: string | undefined;
		try {
			uid = actorFrom(request).uid;

			return await savePreferences(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'tableAssignment.tablesSavePreferences',
				userId: uid,
				metadata: { sessionId: request.data?.sessionId },
			});
		}
	},
);
