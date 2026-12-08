import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import {
	TABLE_ASSIGNMENT_FULL_NAME_MAX_LENGTH,
	functionConfig,
	tableAssignmentNameKey,
	tableAssignmentParticipantId,
} from '@freedi/shared-types';
import type {
	TableAssignment,
	TableAssignmentCounter,
	TableAssignmentParticipant,
	TableAssignmentRosterEntry,
	TablesNameMatch,
	TablesRegisterRequest,
	TablesRegisterResponse,
} from '@freedi/shared-types';
import { db } from '../db';
import {
	FULL_NAME_MIN_LENGTH,
	REGISTRATION_CAP_MAX,
	REGISTRATION_CAP_MIN,
	REGISTRATION_CAP_PER_EXPECTED,
} from './constants';
import { arrivesBySaving, withArrival } from './arrival';
import { rosterEntryFrom } from './roster';
import {
	actorFrom,
	counterRef,
	participantRef,
	readSession,
	requireId,
	rosterByNameQuery,
	rosterRef,
} from './tablesAccess';
import { TablesError, toHttpsError } from './tablesErrors';
import { cleanText, requireText } from './validation';

const NAME_MATCHES: readonly TablesNameMatch[] = ['ask', 'claim', 'separate'];
const NAME_MATCH_DEFAULT: TablesNameMatch = 'ask';
/** Two results are enough to know a name is not unique. */
const NAMESAKE_QUERY_LIMIT = 2;

function parseCanLead(value: unknown): boolean | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== 'boolean') {
		throw new TablesError('invalid-argument', 'canLeadTable must be true or false');
	}

	return value;
}

/** The record with the volunteer mark set or cleared; no change when `canLead` is undefined. */
function withLeadMark(
	participant: TableAssignmentParticipant,
	canLead: boolean | undefined,
): TableAssignmentParticipant {
	if (canLead === undefined) return participant;
	const marked = { ...participant };

	delete marked.canLeadTable;

	return canLead ? { ...marked, canLeadTable: true } : marked;
}

function parseNameMatch(value: unknown): TablesNameMatch {
	if (value === undefined) return NAME_MATCH_DEFAULT;
	if (!NAME_MATCHES.includes(value as TablesNameMatch)) {
		throw new TablesError('invalid-argument', 'nameMatch must be ask, claim or separate');
	}

	return value as TablesNameMatch;
}

/** How many may register: scales with what the host expects, within fixed bounds. */
export function registrationCap(expectedParticipants: number | undefined): number {
	const scaled = (expectedParticipants ?? 0) * REGISTRATION_CAP_PER_EXPECTED;

	return Math.min(REGISTRATION_CAP_MAX, Math.max(REGISTRATION_CAP_MIN, scaled));
}

/** The one other registration this name could continue, or undefined when the rule does not apply. */
async function findNamesake(
	tx: Transaction,
	firestore: Firestore,
	session: TableAssignment,
	fullName: string,
): Promise<TableAssignmentParticipant | undefined> {
	if (!session.settings.allowReturnByName || session.status !== 'registrationOpen') {
		return undefined;
	}
	const sessionId = session.tableAssignmentId;
	const nameKey = tableAssignmentNameKey(fullName);
	const matches = await tx.get(
		rosterByNameQuery(firestore, sessionId, nameKey).limit(NAMESAKE_QUERY_LIMIT),
	);
	if (matches.size !== 1) return undefined;

	const { uid } = matches.docs[0].data() as TableAssignmentRosterEntry;
	const record = await tx.get(
		participantRef(firestore, tableAssignmentParticipantId(sessionId, uid)),
	);

	return record.data() as TableAssignmentParticipant | undefined;
}

/** Writes the caller's private record and name card; the count is the caller's to change. */
function saveRegistration(
	tx: Transaction,
	firestore: Firestore,
	participant: TableAssignmentParticipant,
): TablesRegisterResponse {
	const id = tableAssignmentParticipantId(participant.sessionId, participant.uid);
	tx.set(participantRef(firestore, id), participant);
	tx.set(rosterRef(firestore, id), rosterEntryFrom(participant));

	return { outcome: 'registered', participant };
}

/**
 * A registered caller registering again. Once tables are public a name is what
 * people were told, and a taken-over registration keeps the name that won it,
 * or a claim could be used to take a seat and then hide under another name.
 */
function updateName(
	tx: Transaction,
	firestore: Firestore,
	session: TableAssignment,
	stored: TableAssignmentParticipant,
	fullName: string,
	canLead: boolean | undefined,
	now: number,
): TablesRegisterResponse {
	if (!stored.claimedByName && session.status !== 'published') {
		// The mark is the person's own until arranging; after that only the host changes it.
		const mark = session.status === 'registrationOpen' ? canLead : undefined;
		const saved = withLeadMark({ ...stored, fullName }, mark);

		// Any save while arrival is open counts as arriving.
		return saveRegistration(
			tx,
			firestore,
			arrivesBySaving(session) ? withArrival(saved, now) : saved,
		);
	}
	if (tableAssignmentNameKey(fullName) !== tableAssignmentNameKey(cleanText(stored.fullName))) {
		throw stored.claimedByName
			? new TablesError(
					'failed-precondition',
					'A registration continued by full name cannot be renamed',
					'claimed-by-name',
				)
			: new TablesError(
					'failed-precondition',
					'Names cannot change once the tables are published',
					'name-locked',
				);
	}

	return { outcome: 'registered', participant: stored };
}

/**
 * `tablesRegister` (any signed-in caller, anonymous included): upserts the
 * caller's private record and name card. Allowed while registration is open,
 * and after publishing so latecomers can still register (they stay unseated
 * until the host publishes a new run). Registering again only updates the
 * name; preferences, position, table and the claim flag are kept. No rename
 * once published, nor of a registration taken over by name.
 *
 * Return by full name: a caller who is not registered yet, typing a name that
 * exactly one other registration has, in a session with the setting on and
 * registration open, chooses through `nameMatch`. A name is not a secret
 * (audit S2), so a claim takes nothing from that registration: its answers,
 * its seat and its personal link stay where they are. The caller gets a new,
 * empty registration of their own (its personal link is a new code), marked
 * `claimedByName` on the name card so the host sees two cards of one name and
 * removes the one that is not real (the host's remove-participant flow). That
 * is the "I lost my phone" path: the host resolves it.
 *
 * The counter is a blind increment, so a crowd registering at once does not
 * make every transaction contend on the same document. For the same reason
 * the registration cap reads the count before the transaction: it is a soft
 * limit that a burst can pass by a little, there to stop a flood. Only a new
 * registration is refused (a claim is one); an update adds nobody.
 */
export async function register(
	firestore: Firestore,
	uid: string,
	req: TablesRegisterRequest,
	now: number = Date.now(),
): Promise<TablesRegisterResponse> {
	const sessionId = requireId(req?.sessionId, 'sessionId');
	const fullName = requireText(
		req.fullName,
		'fullName',
		FULL_NAME_MIN_LENGTH,
		TABLE_ASSIGNMENT_FULL_NAME_MAX_LENGTH,
	);
	const nameMatch = parseNameMatch(req.nameMatch);
	const canLead = parseCanLead(req.canLeadTable);
	const ref = participantRef(firestore, tableAssignmentParticipantId(sessionId, uid));
	const counter = await counterRef(firestore, sessionId).get();
	const registeredSoFar = (counter.data() as TableAssignmentCounter | undefined)?.registered ?? 0;

	return firestore.runTransaction(async (tx) => {
		const session = await readSession(tx, firestore, sessionId);
		if (session.status !== 'registrationOpen' && session.status !== 'published') {
			throw new TablesError(
				'failed-precondition',
				'Registration is not open',
				'registration-closed',
			);
		}
		const snap = await tx.get(ref);
		if (snap.exists) {
			return updateName(
				tx,
				firestore,
				session,
				snap.data() as TableAssignmentParticipant,
				fullName,
				canLead,
				now,
			);
		}

		const fresh: TableAssignmentParticipant = {
			sessionId,
			uid,
			fullName,
			preferences: [],
			registeredAt: now,
		};
		const namesake = await findNamesake(tx, firestore, session, fullName);
		if (namesake && nameMatch === 'ask') return { outcome: 'nameExists' };
		if (registeredSoFar >= registrationCap(session.settings.expectedParticipants)) {
			throw new TablesError(
				'failed-precondition',
				'This session has reached its registration limit',
				'registration-full',
			);
		}

		tx.set(
			counterRef(firestore, sessionId),
			{ sessionId, registered: FieldValue.increment(1) },
			{ merge: true },
		);

		const claimed = Boolean(namesake) && nameMatch === 'claim';

		const registration = claimed ? { ...fresh, claimedByName: true } : fresh;

		const saved = withLeadMark(registration, canLead);

		// Registering while arrival is open, or after publishing, is arriving.
		return saveRegistration(
			tx,
			firestore,
			arrivesBySaving(session) ? withArrival(saved, now) : saved,
		);
	});
}

export const tablesRegister = onCall(
	{ region: functionConfig.region, memory: '512MiB' },
	async (request: CallableRequest<TablesRegisterRequest>): Promise<TablesRegisterResponse> => {
		let uid: string | undefined;
		try {
			uid = actorFrom(request).uid;

			return await register(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'tableAssignment.tablesRegister',
				userId: uid,
				metadata: { sessionId: request.data?.sessionId },
			});
		}
	},
);
