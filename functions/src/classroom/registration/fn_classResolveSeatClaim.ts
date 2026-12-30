import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import {
	CLASS_SEAT_CLAIMS_COLLECTION,
	NEEDS_REFUSAL,
	functionConfig,
	tableAssignmentNameKey,
} from '@freedi/shared-types';
import type {
	ClassResolveSeatClaimRequest,
	ClassResolveSeatClaimResponse,
	ClassSeatClaim,
} from '@freedi/shared-types';
import { db } from '../../db';
import { assertWorkspaceAdmin, requireId, requireUid } from '../classroomAccess';
import { ClassroomError, toHttpsError } from '../classroomErrors';
import { returnStudent } from '../needs/actions/returnStudent';
import { isNamedStudent, membersOfLesson, nameKeyOf } from '../studentName';
import { arriveOnRegistration } from './arrival';
import { loadConnectedLesson, registrationSeatByIdQuery } from './registrationAccess';
import type { RegistrationSeatDoc } from './registrationAccess';
import { seatClaimRef } from './seatClaims';

/**
 * `classResolveSeatClaim` (admin): the teacher's answer to an "it's me"
 * request (audit S1). Approve performs what the press used to do at once: the
 * requester takes the registration's seat and the device that held it is told
 * "the discussion continues on another device". Other pending requests for the
 * same seat are denied with it. Deny moves nobody.
 */
export async function resolveSeatClaim(
	firestore: Firestore,
	uid: string,
	req: ClassResolveSeatClaimRequest,
	now: number = Date.now(),
): Promise<ClassResolveSeatClaimResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	const requesterUid = requireId(req?.requesterUid, 'requesterUid');
	if (typeof req?.approve !== 'boolean') {
		throw new ClassroomError('invalid-argument', 'approve must be true or false');
	}
	await assertWorkspaceAdmin(firestore, mainId, uid);
	const ref = seatClaimRef(firestore, requesterUid, mainId);
	const claim = (await ref.get()).data() as ClassSeatClaim | undefined;
	if (!claim || claim.mainId !== mainId || claim.status !== 'pending') {
		throw new ClassroomError(
			'failed-precondition',
			'This request was answered already',
			'seat-claim-resolved',
		);
	}
	if (!req.approve) {
		await ref.update({ status: 'denied', resolvedAt: now, lastUpdate: now });

		return { status: 'denied' };
	}
	if (claim.seatId === '') {
		return approveReturn(firestore, claim, req.heldUid, now);
	}

	const connected = await loadConnectedLesson(firestore, mainId);
	const ledgers = await registrationSeatByIdQuery(firestore, mainId, claim.seatId).limit(1).get();
	const ledger = ledgers.docs[0]?.data() as RegistrationSeatDoc | undefined;
	if (!ledger) throw new ClassroomError('not-found', 'The seat is gone', 'seat-taken');
	await arriveOnRegistration(firestore, {
		connected,
		registrationUid: ledger.registrationUid,
		fullName: ledger.fullName,
		callerUid: requesterUid,
		now,
	});
	await ref.update({ status: 'approved', resolvedAt: now, lastUpdate: now });
	await denyRivals(firestore, mainId, claim, now);

	return { status: 'approved' };
}

/**
 * A needs game's request to return: the requester takes the place of the student the teacher
 * picked, or of the one student who has the name asked for (needs/actions/returnStudent.ts).
 */
async function approveReturn(
	firestore: Firestore,
	claim: ClassSeatClaim,
	picked: string | undefined,
	now: number,
): Promise<ClassResolveSeatClaimResponse> {
	const { mainId, requesterUid: fromUid } = claim;
	const heldUid = picked ? requireId(picked, 'heldUid') : await onlyStudentNamed(firestore, claim);
	const refusal = await returnStudent(firestore, {
		mainId,
		fromUid,
		heldUid,
		now,
		answersClaim: true,
	});
	if (refusal === NEEDS_REFUSAL.notNow) {
		throw new ClassroomError('failed-precondition', 'The class is being worked on', 'not-now');
	}
	if (refusal === NEEDS_REFUSAL.notLive) {
		throw new ClassroomError('failed-precondition', 'The game has ended', 'not-live');
	}
	if (refusal) throw noMatch();

	return { status: 'approved' };
}

const noMatch = (): ClassroomError =>
	new ClassroomError('failed-precondition', 'Nobody to return to', 'no-match');

async function onlyStudentNamed(firestore: Firestore, claim: ClassSeatClaim): Promise<string> {
	const key = tableAssignmentNameKey(claim.fullName);
	const found = (await membersOfLesson(firestore, claim.mainId)).filter(
		(sub) => sub.userId !== claim.requesterUid && isNamedStudent(sub) && nameKeyOf(sub) === key,
	);
	if (found.length !== 1) throw noMatch();

	return found[0].userId;
}

/** Other devices that asked for the same seat: the seat is settled, their requests are not. */
async function denyRivals(
	firestore: Firestore,
	mainId: string,
	approved: ClassSeatClaim,
	now: number,
): Promise<void> {
	const all = await firestore
		.collection(CLASS_SEAT_CLAIMS_COLLECTION)
		.where('mainId', '==', mainId)
		.get();
	const rivals = all.docs.filter((d) => {
		const c = d.data() as ClassSeatClaim;

		return (
			c.status === 'pending' &&
			c.seatId === approved.seatId &&
			c.requesterUid !== approved.requesterUid
		);
	});
	await Promise.all(
		rivals.map((d) => d.ref.update({ status: 'denied', resolvedAt: now, lastUpdate: now })),
	);
}

export const classResolveSeatClaim = onCall(
	{ region: functionConfig.region, memory: '512MiB' },
	async (
		request: CallableRequest<ClassResolveSeatClaimRequest>,
	): Promise<ClassResolveSeatClaimResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);

			return await resolveSeatClaim(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classResolveSeatClaim',
				userId: uid,
				statementId: request.data?.mainId,
			});
		}
	},
);
