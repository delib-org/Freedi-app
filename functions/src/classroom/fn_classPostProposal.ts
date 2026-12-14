import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import {
	CLASS_PROPOSAL_MAX_LENGTH,
	Collections,
	StatementType,
	createStatementObject,
	functionConfig,
	proposalLimitOf,
} from '@freedi/shared-types';
import type {
	ClassPostProposalRequest,
	ClassPostProposalResponse,
	ClassTable,
	ClassTableMarker,
	Creator,
	Statement,
	StatementSubscription,
} from '@freedi/shared-types';
import { db } from '../db';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { enforceClassRateLimit } from './classroomRateLimit';
import { checkLanguage } from '../fn_profanityChecker';
import type { LanguageVerdict } from '../fn_profanityChecker';
import {
	loadChallenge,
	loadMain,
	loadTables,
	requireId,
	requireUid,
	tableRef,
} from './classroomAccess';
import { creatorOf, loadMembership } from './classroomMembers';
import { ClassroomError, toHttpsError } from './classroomErrors';
import { requestImpactEstimate } from '../impactEstimate/request';
import { writeLanguageFlag } from './languageFlags';
import { assertLessonNotEnded, assertLessonRunning, lessonStepOf } from './lessonStatusGuard';
import { afterProposalSent, assertHoldsPen } from './tablePen';
import { noDeviceCreator, requireNoDeviceMember } from './noDeviceMembers';
import {
	assertBallotNotFrozen,
	assertMayAddProposal,
	cleanProposalText,
	ownProposalsOf,
} from './proposalLogic';

/**
 * `classPostProposal` (IA 24.3): a proposal under the lesson's challenge question,
 * written by the server so the AI language check cannot be skipped (the rules
 * refuse a client create there). Same fields as the phone wrote before: an option
 * with a `classTable` marker, which the consolidated `onStatementCreated` turns
 * into the author's auto +1.
 *
 * How many an author may send is the lesson's setting (`proposalLimitOf`, one
 * unless the teacher chose unlimited). The limit is checked again inside the
 * transaction that writes, so two sends racing past the first check cannot both land.
 *
 * `forStudentId` (the lesson's teacher only): the proposal is written for a student
 * without a device who sits at a table of this lesson. It counts as theirs in every
 * way, the limit included; `classTable.enteredByUid` says who entered it, and no
 * name goes on the document.
 *
 * Refused words: nothing is written, the teacher is flagged, the answer is
 * `{ ok: false, reason: 'language' }`. A detector failure (`unchecked`) publishes
 * the text with `classLanguageUncheckedAt`, for the teacher to look at: a failure
 * must never accuse a child, nor let a prompt trick slip through unseen, nor stop
 * a whole class while the model is down. The teacher's own text is not checked. `proposalId` is the client's, so a retry after a
 * dropped answer is the same write.
 *
 * When the lesson has impact estimates on, the send that wrote the proposal also
 * asks for one (impactEstimate/request.ts). A retry does not ask again, and a
 * failed ask never fails the send.
 */

export interface PostProposalDeps {
	/** The language check; never throws (see checkLanguage). */
	detect: (text: string) => Promise<LanguageVerdict>;
	now?: () => number;
}

const ALREADY_EXISTS = 6; // gRPC status of create() on an existing document

interface ProposalAuthor {
	id: string;
	creator: Creator;
	marker: ClassTableMarker;
}

/** Who the proposal belongs to: the caller, or the student the teacher is entering it for. */
async function resolveAuthor(
	firestore: Firestore,
	actorUid: string,
	req: ClassPostProposalRequest,
	mainId: string,
	main: Statement,
	teacher: boolean,
	sub: StatementSubscription | undefined,
): Promise<ProposalAuthor> {
	if (req.forStudentId === undefined || req.forStudentId === null) {
		return {
			id: actorUid,
			creator: creatorOf(actorUid, sub, main),
			// The table is server-written on the student's subscription: the auto +1 needs it to match.
			marker: { tableId: sub?.tableId ?? '', shared: false, coAuthors: [] },
		};
	}
	if (!teacher) {
		throw new ClassroomError('permission-denied', "Only the lesson's teacher can do this");
	}
	const { member, table } = requireNoDeviceMember(
		await loadTables(firestore, mainId),
		mainId,
		requireId(req.forStudentId, 'forStudentId'),
	);

	return {
		id: member.id,
		creator: noDeviceCreator(member.id),
		marker: { tableId: table.tableId, shared: false, coAuthors: [], enteredByUid: actorUid },
	};
}

/**
 * The table whose pen this send needs: a student's own, at the Proposals step. A teacher's
 * entry needs none. A lesson always deals its students to tables when it starts (there is no
 * "everyone together" mode), so a student with no table is refused as `no-pen`: the phone shows
 * "wait for the teacher" instead of a box.
 */
function penTableOf(
	firestore: Firestore,
	main: Statement,
	teacher: boolean,
	sub: StatementSubscription | undefined,
): DocumentReference | undefined {
	if (teacher || lessonStepOf(main) !== 'proposals') return undefined;
	if (!sub?.tableId) throw noPen();

	return tableRef(firestore, sub.tableId);
}

/**
 * The pen exists only at Proposals (tablePen.ts: "The pen is only used at Proposals"), and a
 * student writes only while holding it. So at any other step of a planned lesson a student has
 * no pen and no way to write: refuse, instead of letting a direct call skip the pen (class
 * pentest L-5). A teacher acts for students at any step. A lesson with no plan has no steps,
 * tables or pen at all (an old top-level lesson), so it is left as it was.
 */
function assertProposalsOpenForStudent(main: Statement, teacher: boolean): void {
	const step = lessonStepOf(main);
	if (teacher || step === null || step === 'proposals') return;
	throw new ClassroomError(
		'failed-precondition',
		'The pen is only used at Proposals',
		'not-writing',
	);
}

function noPen(): ClassroomError {
	return new ClassroomError(
		'failed-precondition',
		'Take the pen before sending a proposal',
		'no-pen',
	);
}

export async function postProposal(
	firestore: Firestore,
	actorUid: string,
	req: ClassPostProposalRequest,
	deps: PostProposalDeps,
): Promise<ClassPostProposalResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	const proposalId = requireId(req?.proposalId, 'proposalId');
	const text = cleanProposalText(req?.text);
	const main = await loadMain(firestore, mainId);
	const { teacher, sub } = await loadMembership(firestore, mainId, actorUid, main);
	if (teacher) assertLessonNotEnded(main);
	else assertLessonRunning(main);
	const author = await resolveAuthor(firestore, actorUid, req, mainId, main, teacher, sub);
	const penTableRef = penTableOf(firestore, main, teacher, sub);

	const challenge = await loadChallenge(firestore, mainId);
	assertBallotNotFrozen(challenge);
	const limit = proposalLimitOf(main);
	const authorsProposals = firestore
		.collection(Collections.statements)
		.where('parentId', '==', challenge.statementId)
		.where('creatorId', '==', author.id);
	const held = ownProposalsOf(
		(await authorsProposals.get()).docs.map((d) => d.data() as Statement),
		challenge.statementId,
		author.id,
	);
	// A retry after a dropped answer is the same write, whichever of the author's proposals it is.
	if (held.some((p) => p.statementId === proposalId)) return { ok: true, proposalId };
	assertMayAddProposal(limit, held.length);
	assertProposalsOpenForStudent(main, teacher);
	// At Proposals a student writes only while holding the table's pen (the phone takes it first).
	// Checked after the retry answer above (a retry comes after the send freed the pen) and before the language check.
	if (penTableRef) {
		const penTable = await penTableRef.get();
		if (!penTable.exists) throw noPen();
		assertHoldsPen(penTable.data() as ClassTable, actorUid);
	}

	const now = (deps.now ?? Date.now)();
	const verdict: LanguageVerdict = teacher ? 'clean' : await deps.detect(text);
	if (verdict === 'offensive') {
		await writeLanguageFlag(firestore, {
			mainId,
			uid: actorUid,
			kind: 'proposal',
			text,
			maxLength: CLASS_PROPOSAL_MAX_LENGTH,
			now,
		});

		return { ok: false, reason: 'language' };
	}

	const built = createStatementObject({
		statementId: proposalId,
		statement: text,
		statementType: StatementType.option,
		parentId: challenge.statementId,
		parentAccessScope: challenge.accessScope,
		topParentId: main.topParentId || mainId,
		parents: [...(main.parents ?? []), mainId, challenge.statementId],
		creatorId: author.id,
		creator: author.creator,
	});
	if (!built) throw new ClassroomError('internal', 'The proposal could not be built');
	const ref = firestore.collection(Collections.statements).doc(proposalId);
	let wroteProposal = false;
	try {
		await firestore.runTransaction(async (tx) => {
			wroteProposal = false;
			const fresh = ownProposalsOf(
				(await tx.get(authorsProposals)).docs.map((d) => d.data() as Statement),
				challenge.statementId,
				author.id,
			);
			const tableSnap = penTableRef ? await tx.get(penTableRef) : undefined;
			if (fresh.some((p) => p.statementId === proposalId)) return;
			assertMayAddProposal(limit, fresh.length);
			const penTable = tableSnap?.exists ? (tableSnap.data() as ClassTable) : undefined;
			if (penTableRef && !penTable) throw noPen();
			if (penTable) assertHoldsPen(penTable, actorUid);
			tx.create(ref, {
				...built,
				createdAt: now,
				lastUpdate: now,
				classTable: author.marker,
				...(verdict === 'unchecked' ? { classLanguageUncheckedAt: now } : {}),
			});
			wroteProposal = true;
			// The send frees the pen and counts the writer; the last one moves the table to rate.
			if (penTableRef && penTable) tx.set(penTableRef, afterProposalSent(penTable, actorUid, now));
		});
	} catch (error) {
		if ((error as { code?: number }).code !== ALREADY_EXISTS) throw error;
		// Two sends of the same id raced: the first one wrote it. An id that is someone else's is no
		// retry: answering "sent" there would tell the writer their words landed when they did not.
		const existing = (await ref.get()).data() as Statement | undefined;
		if (existing?.creatorId !== author.id) {
			throw new ClassroomError(
				'failed-precondition',
				'This proposal id is taken',
				'proposal-id-taken',
			);
		}
		wroteProposal = false;
	}
	if (wroteProposal) {
		await requestImpactEstimate(firestore, {
			main,
			mainId,
			proposalId,
			authorId: author.id,
			text,
			now,
		});
	}

	return { ok: true, proposalId };
}

export const classPostProposal = onCall(
	{ region: functionConfig.region },
	async (
		request: CallableRequest<ClassPostProposalRequest>,
	): Promise<ClassPostProposalResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceClassRateLimit(
				request,
				RATE_BUDGETS.classPostProposal,
				uid,
				request.data?.mainId,
				'mainId',
			);

			return await postProposal(db, uid, request.data, { detect: checkLanguage });
		} catch (error) {
			// Never the text: it is a child's words, and this is Cloud Logging.
			throw toHttpsError(error, {
				operation: 'classroom.classPostProposal',
				userId: uid,
				statementId: request.data?.mainId,
				metadata: {
					proposalId: request.data?.proposalId,
					forStudentId: request.data?.forStudentId,
				},
			});
		}
	},
);
