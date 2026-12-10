import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import {
	Collections,
	campOf,
	functionConfig,
	mergeClassSide,
	shownSupport,
	supportBySide,
	tableAssignmentParticipantId,
} from '@freedi/shared-types';
import type {
	ClassSide,
	ClassRegistrationSupportRequest,
	ClassRegistrationSupportResponse,
	StatementSubscription,
	SupportSubscription,
	TableAssignmentParticipant,
} from '@freedi/shared-types';
import { db } from '../../db';
import { RATE_BUDGETS } from '../../config/rateBudgets';
import { enforceClassRateLimit } from '../classroomRateLimit';
import {
	isWorkspaceAdmin,
	loadChallenge,
	requireId,
	requireUid,
	subscriptionRef,
} from '../classroomAccess';
import { ClassroomError, toHttpsError } from '../classroomErrors';
import { classSideRef, lockSides } from '../classSides';
import { gateOf, supportShownToAll, supportStepOpen } from '../supportAccess';
import { loadMembership } from '../classroomMembers';
import { loadConnectedLesson, registrationSeatsQuery } from './registrationAccess';
import type { RegistrationSeatDoc } from './registrationAccess';

/**
 * `classRegistrationSupport` (the teacher; a student when support by side is
 * shown to everyone): "Support by side" of a connected lesson whose
 * registration asked the position question (IA tables-class-bridge 2.5).
 * Positions never leave the server and are never copied onto a member: they
 * are read here from the private registrations, turned into camps, and only
 * the totals per camp go out, under the registration's two poles.
 */
export async function registrationSupport(
	firestore: Firestore,
	uid: string,
	req: ClassRegistrationSupportRequest,
): Promise<ClassRegistrationSupportResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	const { main, session } = await loadConnectedLesson(firestore, mainId);
	const challenge = await loadChallenge(firestore, mainId);
	if (!(await isWorkspaceAdmin(firestore, mainId, uid, main))) {
		await loadMembership(firestore, mainId, uid, main);
		if (!supportShownToAll(challenge)) {
			throw new ClassroomError('permission-denied', 'Support by side is not shown yet');
		}
	}
	// The same two gates as classSupportBySide (class pentest L-5): totals only at the
	// steps that freeze every side, and the first answer locks the sides for good,
	// written BEFORE any total leaves, so no total exists that a later change could be
	// compared with.
	if (!supportStepOpen(main)) {
		throw new ClassroomError(
			'failed-precondition',
			'Support by side is shown at Vote and Summary only',
		);
	}
	const question = session.settings.positionQuestion;
	if (!question) {
		throw new ClassroomError('failed-precondition', 'The registration asked no position');
	}
	await lockSides(firestore, mainId);

	const ledger = (await registrationSeatsQuery(firestore, mainId).get()).docs
		.map((d) => d.data() as RegistrationSeatDoc)
		.filter((doc): doc is RegistrationSeatDoc & { classUid: string } => Boolean(doc.classUid));
	const participantRefs = ledger.map((doc) =>
		firestore
			.collection(Collections.tableAssignmentParticipants)
			.doc(tableAssignmentParticipantId(session.tableAssignmentId, doc.registrationUid)),
	);
	const subRefs = ledger.map((doc) => subscriptionRef(firestore, mainId, doc.classUid));
	const sideRefs = ledger.map((doc) => classSideRef(firestore, mainId, doc.classUid));
	const [participants, subs, sides] = await Promise.all([
		participantRefs.length > 0 ? firestore.getAll(...participantRefs) : Promise.resolve([]),
		subRefs.length > 0 ? firestore.getAll(...subRefs) : Promise.resolve([]),
		sideRefs.length > 0 ? firestore.getAll(...sideRefs) : Promise.resolve([]),
	]);
	const rated: SupportSubscription[] = ledger.flatMap((_, i) => {
		const position = (participants[i].data() as TableAssignmentParticipant | undefined)?.position;
		if (position === undefined) return [];
		// The support is private (classSides); a legacy subscription fills in until the backfill.
		const { decisionSupport } = mergeClassSide(
			sides[i].data() as ClassSide | undefined,
			subs[i].data() as StatementSubscription | undefined,
		);

		return [{ camp: campOf(position), decisionSupport }];
	});

	return {
		poleA: question.poleA,
		poleB: question.poleB,
		support: shownSupport(supportBySide(rated, gateOf(challenge, main))),
	};
}

export const classRegistrationSupport = onCall(
	{ region: functionConfig.region, memory: '512MiB' },
	async (
		request: CallableRequest<ClassRegistrationSupportRequest>,
	): Promise<ClassRegistrationSupportResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceClassRateLimit(
				request,
				RATE_BUDGETS.classRegistrationSupport,
				uid,
				request.data?.mainId,
				'mainId',
			);

			return await registrationSupport(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classRegistrationSupport',
				userId: uid,
				statementId: request.data?.mainId,
			});
		}
	},
);
