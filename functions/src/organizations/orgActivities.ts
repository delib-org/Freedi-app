import { HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import {
	Collections,
	OrganizationActivity,
	Role,
	Statement,
	StatementSubscription,
	StatementType,
	Survey,
	getOrganizationActivityId,
} from '@freedi/shared-types';
import { db } from '../db';
import { isSystemAdmin } from '../utils/httpAuth';
import { buildAdminSubscription } from './orgAuth';
import { seedProgress, type BatchWrite, type OrgActorMember } from './orgStatements';

/**
 * Helpers behind "add an existing question to this organization".
 *
 * A linked question is NOT owned by the organization: its `organizationId`,
 * `parentId` and `topParentId` are left exactly as they are, so it keeps
 * working wherever it already lives and can be linked into several
 * organizations at once. The connection lives in `organizationActivities`.
 */

/** Longest org-facing label we accept — a board card, not a description. */
export const MAX_ACTIVITY_LABEL = 140;

/** Subscription roles that already grant administration of a statement. */
const ADMIN_SUB_ROLES: ReadonlySet<Role> = new Set([Role.admin, Role.creator]);

export function activityRef(organizationId: string, statementId: string) {
	return db
		.collection(Collections.organizationActivities)
		.doc(getOrganizationActivityId(organizationId, statementId));
}

/** Trim a caller-supplied label; an empty one means "use the statement's title". */
export function normalizeLabel(label: unknown): string | undefined {
	if (typeof label !== 'string') return undefined;
	const trimmed = label.trim();
	if (!trimmed) return undefined;
	if (trimmed.length > MAX_ACTIVITY_LABEL) {
		throw new HttpsError('invalid-argument', 'The name is too long');
	}

	return trimmed;
}

/** Ancestors worth consulting when asking who a question sits under. */
function ancestorIds(statement: Statement): string[] {
	const ids = [statement.parentId, statement.topParentId, ...(statement.parents ?? [])];

	return Array.from(
		new Set(
			ids.filter((id): id is string => Boolean(id) && id !== 'top' && id !== statement.statementId),
		),
	);
}

/** True for a user the organization trusts: one of its admins, or a system admin. */
async function isTrustedAuthor(
	userId: string,
	adminUserIds: ReadonlySet<string>,
): Promise<boolean> {
	if (adminUserIds.has(userId)) return true;

	return isSystemAdmin(userId);
}

/** Who is asking, and which users the organization already trusts. */
export interface LinkableByOrgInput {
	uid: string;
	organizationId: string;
	adminUserIds: ReadonlySet<string>;
}

/**
 * What a board card may be: a question. A Studio process stage may also hold
 * a Sign document, which is a `document` statement or an `option` / `agreement`
 * statement flagged `isDocument`.
 */
export function isProcessLinkableStatement(statement: Statement): boolean {
	if (statement.statementType === StatementType.question) return true;
	if (statement.statementType === StatementType.document) return true;

	return (
		(statement.statementType === StatementType.option ||
			statement.statementType === StatementType.agreement) &&
		statement.isDocument === true
	);
}

/**
 * The circle-of-trust test. Eligible when the statement was written inside
 * the organization's circle of trust: created by one of its own admins or by a
 * system admin, or sitting under a statement one of them created. Linking
 * grants every org admin authority over it, so this is the line that stops an
 * organization annexing a stranger's work — while leaving its admins free to
 * put each other's questions on the shared board without asking.
 *
 * Ancestry is read from `parents` and `topParentId` rather than walked one
 * document at a time: a statement nested under an admin's question is eligible
 * however deep it sits.
 *
 * `acceptsType` decides which statement types may be linked at all; the board
 * takes questions only, a process stage takes `isProcessLinkableStatement`.
 */
export async function assertLinkableByOrg(
	statement: Statement,
	input: LinkableByOrgInput,
	acceptsType: (statement: Statement) => boolean = (s) =>
		s.statementType === StatementType.question,
): Promise<void> {
	const { uid, adminUserIds } = input;
	if (!acceptsType(statement)) {
		throw new HttpsError('invalid-argument', 'Only questions and surveys can be added');
	}

	// A system admin may place anything; nothing below could widen that.
	if (await isSystemAdmin(uid)) return;

	if (await isTrustedAuthor(statement.creatorId, adminUserIds)) return;

	const ancestors = ancestorIds(statement);
	if (ancestors.length > 0) {
		const refs = ancestors.map((id) => db.collection(Collections.statements).doc(id));
		const snaps = await db.getAll(...refs);
		const creatorIds = Array.from(
			new Set(
				snaps
					.filter((doc) => doc.exists)
					.map((doc) => (doc.data() as Statement).creatorId)
					.filter(Boolean),
			),
		);
		for (const creatorId of creatorIds) {
			if (await isTrustedAuthor(creatorId, adminUserIds)) return;
		}
	}

	throw new HttpsError(
		'permission-denied',
		'That question was not created by anyone in this organization',
	);
}

/** Loads a statement the organization is allowed to put on its board (questions only). */
export async function loadLinkableStatement(input: {
	uid: string;
	organizationId: string;
	statementId: string;
	adminUserIds: ReadonlySet<string>;
}): Promise<Statement> {
	const snap = await db.collection(Collections.statements).doc(input.statementId).get();
	if (!snap.exists) {
		throw new HttpsError('not-found', 'Question not found');
	}
	const statement = snap.data() as Statement;
	await assertLinkableByOrg(statement, input);

	return statement;
}

/**
 * The question a Mass-Consensus survey wraps.
 *
 * A survey is not a statement: it points at statements through `questionIds`,
 * whose first entry is the activity question the survey was built around
 * (`surveyWriter.ts`). Clients cannot read `surveys` at all — there is no rule
 * for the collection — so a pasted survey id has to be resolved here.
 */
export async function resolveSurveyQuestion(surveyId: string): Promise<Survey> {
	const snap = await db.collection(Collections.surveys).doc(surveyId).get();
	if (!snap.exists) {
		throw new HttpsError('not-found', 'Survey not found');
	}
	const survey = snap.data() as Survey;
	if (!survey.questionIds?.[0]) {
		throw new HttpsError('failed-precondition', 'That survey has no questions yet');
	}

	return survey;
}

export interface LinkActivityWritesInput {
	/**
	 * Every question the link covers. One for a bare question; for a survey,
	 * all of its questions — the survey is the unit the consultant added, so
	 * the organization administers it whole. `statements[0]` carries the link
	 * record and the board card.
	 */
	statements: Statement[];
	organizationId: string;
	admins: OrgActorMember[];
	activity: OrganizationActivity;
	/** Statement ids that already have a `questionProgress` doc. */
	hasProgress: ReadonlySet<string>;
	/** Per statement, the users whose admin/creator role must not be touched. */
	skipSubscriptionFor: ReadonlyMap<string, ReadonlySet<string>>;
	now: number;
	/**
	 * Whether the link is a card on the board and so counts in the
	 * organization's `questionCount`. A Studio process stage link is not a card
	 * (default true).
	 */
	countAsBoardCard?: boolean;
}

/**
 * Batch writes for linking: the link record, an admin subscription per org
 * admin who lacks one on each covered question, the org's question counter
 * and a progress seed for any question that has none. The statement documents
 * themselves are untouched.
 */
export function linkActivityWrites(input: LinkActivityWritesInput): BatchWrite[] {
	const {
		statements,
		organizationId,
		admins,
		activity,
		hasProgress,
		skipSubscriptionFor,
		now,
		countAsBoardCard = true,
	} = input;
	const writes: BatchWrite[] = [];
	const [head] = statements;

	writes.push((batch) => batch.set(activityRef(organizationId, head.statementId), activity));

	statements.forEach((statement) => {
		const held = skipSubscriptionFor.get(statement.statementId) ?? new Set<string>();
		admins.forEach((admin) => {
			if (held.has(admin.userId)) return;
			const sub = buildAdminSubscription(statement, admin, now);
			writes.push((batch) =>
				batch.set(
					db.collection(Collections.statementsSubscribe).doc(sub.statementsSubscribeId),
					sub,
					{ merge: true },
				),
			);
		});

		if (hasProgress.has(statement.statementId)) return;
		// A progress doc is per-statement, not per-org: if the question already
		// belongs to another organization that owning id stays authoritative —
		// it is what the progress writer would derive from the top parent anyway.
		writes.push((batch) =>
			batch.set(
				db.collection(Collections.questionProgress).doc(statement.statementId),
				seedProgress(
					statement.statementId,
					statement.topParentId ?? statement.statementId,
					statement.organizationId ?? organizationId,
					now,
				),
			),
		);
	});

	// One card on the board, whatever the link covers.
	if (countAsBoardCard) {
		writes.push((batch) =>
			batch.update(db.collection(Collections.organizations).doc(organizationId), {
				questionCount: FieldValue.increment(1),
				lastUpdate: now,
			}),
		);
	}

	return writes;
}

/**
 * Which of `userIds` already hold an admin or creator subscription on the
 * statement. Those are left alone on link and on unlink.
 */
export async function existingAdminSubscribers(
	statementIds: string[],
	userIds: string[],
): Promise<Map<string, Set<string>>> {
	const held = new Map<string, Set<string>>();
	statementIds.forEach((statementId) => held.set(statementId, new Set<string>()));
	await Promise.all(
		statementIds.flatMap((statementId) =>
			userIds.map(async (userId) => {
				const snap = await db
					.collection(Collections.statementsSubscribe)
					.doc(`${userId}--${statementId}`)
					.get();
				if (!snap.exists) return;
				const role = (snap.data() as StatementSubscription).role;
				if (role && ADMIN_SUB_ROLES.has(role)) held.get(statementId)?.add(userId);
			}),
		),
	);

	return held;
}

/** All linked statement ids for an organization. */
export async function listOrgLinkedStatementIds(organizationId: string): Promise<string[]> {
	const snap = await db
		.collection(Collections.organizationActivities)
		.where('organizationId', '==', organizationId)
		.get();

	return snap.docs.map((doc) => (doc.data() as OrganizationActivity).statementId);
}

/**
 * Which of `userIds` should lose admin when a link is removed: those whose
 * subscription still exists and still reads `admin`. A member removed from the
 * org in the meantime has already been demoted, and a subscription someone
 * upgraded to creator since is not the link's to take away.
 */
export async function demotableSubscribers(
	statementIds: string[],
	userIds: string[],
): Promise<Array<{ userId: string; statementId: string }>> {
	const demotable: Array<{ userId: string; statementId: string }> = [];
	await Promise.all(
		statementIds.flatMap((statementId) =>
			userIds.map(async (userId) => {
				const snap = await db
					.collection(Collections.statementsSubscribe)
					.doc(`${userId}--${statementId}`)
					.get();
				if (!snap.exists) return;
				if ((snap.data() as StatementSubscription).role === Role.admin) {
					demotable.push({ userId, statementId });
				}
			}),
		),
	);

	return demotable;
}

/**
 * Writes that remove a link: the record, the counter, and the subscriptions
 * the link granted — across every question it covered, which for a survey is
 * all of its questions.
 */
export function unlinkActivityWrites(
	organizationId: string,
	statementId: string,
	demotions: ReadonlyArray<{ userId: string; statementId: string }>,
	now: number,
	options: { countAsBoardCard?: boolean } = {},
): BatchWrite[] {
	const { countAsBoardCard = true } = options;
	const writes: BatchWrite[] = [(batch) => batch.delete(activityRef(organizationId, statementId))];
	// The mirror of linkActivityWrites: only a board card was ever counted.
	if (countAsBoardCard) {
		writes.push((batch) =>
			batch.update(db.collection(Collections.organizations).doc(organizationId), {
				questionCount: FieldValue.increment(-1),
				lastUpdate: now,
			}),
		);
	}
	demotions.forEach((demotion) => {
		writes.push((batch) =>
			batch.update(
				db
					.collection(Collections.statementsSubscribe)
					.doc(`${demotion.userId}--${demotion.statementId}`),
				{ role: Role.member, lastUpdate: now },
			),
		);
	});

	return writes;
}
