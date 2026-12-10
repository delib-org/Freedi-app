import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import {
	CLASS_SIDES_COLLECTION,
	Collections,
	StatementType,
	functionConfig,
} from '@freedi/shared-types';
import type {
	ClassResetVoteRequest,
	ClassResetVoteResponse,
	ClassSide,
	Statement,
} from '@freedi/shared-types';
import { db } from '../db';
import { assertWorkspaceAdmin, loadChallenge, requireId, requireUid } from './classroomAccess';
import { toHttpsError } from './classroomErrors';
import { assertLessonNotEnded } from './lessonStatusGuard';
import { commitInBatches } from './batchedWrites';
import type { BatchedWrite } from './batchedWrites';
import { assertVoteResettable } from './resetVoteLogic';

/**
 * `classResetVote` (admin, IA 18.4): the class votes again on the same
 * proposals. Deleting a vote doc never subtracts from the tally (fn_vote skips
 * a deleted vote), so the tally is cleared here, last, once the votes are gone.
 *
 * Order: 1) votes, 2) isVoted on options, 3) decisionSupport on the side docs,
 * 4) the challenge question (selections, topVotedOption, the ballot itself: the vote goes
 * back to "not opened"). A failed
 * run can be repeated: every step is a plain delete or clear.
 */

async function voteWrites(firestore: Firestore, challengeId: string): Promise<BatchedWrite[]> {
	const snap = await firestore
		.collection(Collections.votes)
		.where('parentId', '==', challengeId)
		.get();

	return snap.docs.map((d) => ({ kind: 'delete' as const, ref: d.ref }));
}

async function isVotedWrites(firestore: Firestore, challengeId: string): Promise<BatchedWrite[]> {
	const snap = await firestore
		.collection(Collections.statements)
		.where('parentId', '==', challengeId)
		.get();

	return snap.docs
		.filter((d) => {
			const s = d.data() as Statement;

			return s.statementType === StatementType.option && s.isVoted === true;
		})
		.map((d) => ({ kind: 'update' as const, ref: d.ref, data: { isVoted: false } }));
}

/** decisionSupport is cleared on the private side docs and on any legacy subscription still holding one. */
async function supportWrites(firestore: Firestore, mainId: string): Promise<BatchedWrite[]> {
	const [sidesSnap, subsSnap] = await Promise.all([
		firestore.collection(CLASS_SIDES_COLLECTION).where('mainId', '==', mainId).get(),
		firestore.collection(Collections.statementsSubscribe).where('statementId', '==', mainId).get(),
	]);
	const hasSupport = (d: QueryDocumentSnapshot): boolean =>
		typeof (d.data() as Pick<ClassSide, 'decisionSupport'>).decisionSupport === 'number';

	return [...sidesSnap.docs, ...subsSnap.docs].filter(hasSupport).map((d) => ({
		kind: 'update' as const,
		ref: d.ref,
		data: { decisionSupport: FieldValue.delete() },
	}));
}

/**
 * Stops new votes before anything is deleted: an open ballot is paused (the votes rule refuses
 * every vote while pausedAt is set), inside a transaction that also re-checks the reset is
 * allowed on the ballot as it is right now. A vote cast between the teacher's first look and
 * this write would otherwise survive the delete.
 */
async function stopVotes(firestore: Firestore, mainId: string, challengeId: string): Promise<void> {
	const mainRef = firestore.collection(Collections.statements).doc(mainId);
	const challengeRef = firestore.collection(Collections.statements).doc(challengeId);
	await firestore.runTransaction(async (tx) => {
		const [mainSnap, challengeSnap] = await Promise.all([tx.get(mainRef), tx.get(challengeRef)]);
		const main = mainSnap.exists ? (mainSnap.data() as Statement) : null;
		const ballot = (challengeSnap.data() as Statement | undefined)?.statementSettings?.ballot;
		assertVoteResettable(ballot, main);
		if (typeof ballot.closedAt === 'number' || typeof ballot.pausedAt === 'number') return;
		const pausedAt = Date.now();
		tx.update(challengeRef, {
			'statementSettings.ballot.pausedAt': pausedAt,
			lastUpdate: pausedAt,
		});
	});
}

async function clearChallenge(firestore: Firestore, challengeId: string): Promise<void> {
	await firestore.collection(Collections.statements).doc(challengeId).update({
		selections: FieldValue.delete(),
		topVotedOption: FieldValue.delete(),
		// No ballot = the vote is not opened (Trello VFeJLdnh): the teacher opens it again or skips it.
		'statementSettings.ballot': FieldValue.delete(),
		lastUpdate: Date.now(),
	});
}

export async function resetVote(
	firestore: Firestore,
	actorUid: string,
	req: ClassResetVoteRequest,
): Promise<ClassResetVoteResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	const main = await assertWorkspaceAdmin(firestore, mainId, actorUid);
	assertLessonNotEnded(main);
	const challenge = await loadChallenge(firestore, mainId);
	assertVoteResettable(challenge.statementSettings?.ballot, main);

	// 1) no new votes, 2) delete the votes, 3) clear what they tallied, 4) sweep again.
	await stopVotes(firestore, mainId, challenge.statementId);

	const votes = await voteWrites(firestore, challenge.statementId);
	await commitInBatches(firestore, votes);
	await commitInBatches(firestore, await isVotedWrites(firestore, challenge.statementId));
	await commitInBatches(firestore, await supportWrites(firestore, mainId));
	await clearChallenge(firestore, challenge.statementId);

	// A vote that was still being written when the first sweep ran (or a trigger that tallied
	// late) is removed here, and the tally cleared again.
	const stragglers = await voteWrites(firestore, challenge.statementId);
	if (stragglers.length > 0) {
		await commitInBatches(firestore, stragglers);
		await commitInBatches(firestore, await isVotedWrites(firestore, challenge.statementId));
		await clearChallenge(firestore, challenge.statementId);
	}

	return { votesDeleted: votes.length + stragglers.length };
}

export const classResetVote = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<ClassResetVoteRequest>): Promise<ClassResetVoteResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);

			return await resetVote(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classResetVote',
				userId: uid,
				statementId: request.data?.mainId,
			});
		}
	},
);
