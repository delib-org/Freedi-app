import { FieldValue } from 'firebase-admin/firestore';
import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';
import {
	CLASS_AWAY_MARKS_COLLECTION,
	CLASS_COMPARISONS_COLLECTION,
	CLASS_GROUP_PROPOSALS_COLLECTION,
	CLASS_NEED_CHOICES_COLLECTION,
	CLASS_OWN_QUESTIONS_COLLECTION,
	CLASS_PROPOSAL_RATINGS_COLLECTION,
	CLASS_RAW_NEEDS_COLLECTION,
	CLASS_SEAT_CLAIMS_COLLECTION,
	MIX_STATUS,
	NEEDS_GAME_STATUS,
	NEEDS_REFUSAL,
	Role,
	WORK_STATUS,
	needsStudentDocId,
	opensGroups,
	tableAssignmentNameKey,
} from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	ClassSeatClaim,
	NeedsRefusal,
	StatementSubscription,
} from '@freedi/shared-types';
import { logError } from '../../../utils/errorHandling';
import { subscriptionRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { classSideRef } from '../../classSides';
import { updateClassStudentCount } from '../../classStudentCount';
import { seatClaimRef } from '../../registration/seatClaims';
import { isNamedStudent, nameClaimRef, nameKeyOf } from '../../studentName';
import { handOverPlace, placeRef, sinceOf } from '../../studentPlace';
import { dealToNewcomer } from '../compare/deal';
import { seatAtRating } from '../rating/newSeat';
import { readSeats, writeSeats } from '../seats/seatStore';
import { takePlace } from './returnSeats';

/**
 * A returning student: everything of `heldUid` moves to `fromUid`, the phone they use now, in
 * one transaction. Where both have a document, the old one wins. The old identity leaves the
 * class and its phone says that the discussion goes on elsewhere.
 */

export interface ReturnPress {
	mainId: string;
	/** The phone the student uses now. */
	fromUid: string;
	/** Who they were. */
	heldUid: string;
	now: number;
	/** The teacher answers this phone's own request, which must still wait for her. */
	answersClaim?: boolean;
	/** The name the teacher saw on that request: a request renamed since is not the one. */
	claimName?: string;
}

/** One document per student: collection, and the field that holds the uid. */
const OWN_DOCS = [
	CLASS_RAW_NEEDS_COLLECTION,
	CLASS_NEED_CHOICES_COLLECTION,
	CLASS_PROPOSAL_RATINGS_COLLECTION,
	CLASS_COMPARISONS_COLLECTION,
] as const;

interface Moved {
	ref: DocumentReference;
	to: DocumentReference;
	field: 'uid' | 'userId';
}

function ownDocs(firestore: Firestore, { mainId, fromUid, heldUid }: ReturnPress): Moved[] {
	const byStudent = OWN_DOCS.map((name): Moved => {
		const docs = firestore.collection(name);

		return {
			ref: docs.doc(needsStudentDocId(mainId, heldUid)),
			to: docs.doc(needsStudentDocId(mainId, fromUid)),
			field: 'uid',
		};
	});
	const side: Moved = {
		ref: classSideRef(firestore, mainId, heldUid),
		to: classSideRef(firestore, mainId, fromUid),
		field: 'userId',
	};

	return [...byStudent, side];
}

/** A mix writes needs back by document id, and a deal reads the seats: both end first. */
const isWorking = ({ work, mix }: ClassNeedsGame): boolean =>
	work?.status === WORK_STATUS.running || mix?.status === MIX_STATUS.running;

/** The rights on the group's text and on the student's own questions. */
async function readRights(tx: Transaction, firestore: Firestore, press: ReturnPress) {
	const { mainId, heldUid } = press;
	const [proposals, questions] = await Promise.all([
		tx.get(firestore.collection(CLASS_GROUP_PROPOSALS_COLLECTION).where('mainId', '==', mainId)),
		tx.get(
			firestore
				.collection(CLASS_OWN_QUESTIONS_COLLECTION)
				.where('mainId', '==', mainId)
				.where('uid', '==', heldUid),
		),
	]);

	return { proposals: proposals.docs, questions: questions.docs };
}

function moveRights(
	tx: Transaction,
	{ proposals, questions }: Awaited<ReturnType<typeof readRights>>,
	{ fromUid, heldUid }: ReturnPress,
): void {
	for (const doc of proposals) {
		const { draftBy, sent } = doc.data() as ClassGroupProposal;
		const change = {
			...(draftBy === heldUid ? { draftBy: fromUid } : {}),
			...(sent?.sentBy === heldUid ? { 'sent.sentBy': fromUid } : {}),
		};
		if (Object.keys(change).length > 0) tx.update(doc.ref, change);
	}
	for (const doc of questions) tx.update(doc.ref, { uid: fromUid });
}

/** The new phone becomes the student; the old one is told the seat moved. */
function moveSubscriptions(
	tx: Transaction,
	refs: { from: DocumentReference; held: DocumentReference },
	held: StatementSubscription,
	tableId: string | undefined,
	now: number,
): void {
	tx.update(refs.from, {
		'user.displayName': held.user?.displayName ?? '',
		tableId: tableId ?? FieldValue.delete(),
		joinedStepKey: held.joinedStepKey ?? FieldValue.delete(),
		...(held.sidePickedAt === undefined ? {} : { sidePickedAt: held.sidePickedAt }),
		renameRequested: false,
		seatMovedAt: FieldValue.delete(),
		lastUpdate: now,
	});
	tx.update(refs.held, { tableId: FieldValue.delete(), seatMovedAt: now, lastUpdate: now });
}

async function moveInTransaction(
	tx: Transaction,
	firestore: Firestore,
	press: ReturnPress,
): Promise<NeedsRefusal | null> {
	const { mainId, fromUid, heldUid, now, answersClaim, claimName } = press;
	const refs = {
		from: subscriptionRef(firestore, mainId, fromUid),
		held: subscriptionRef(firestore, mainId, heldUid),
	};
	const claimRef = seatClaimRef(firestore, fromUid, mainId);
	const docs = ownDocs(firestore, press);
	const [seats, fromSnap, heldSnap, claimSnap, rights, owned, heldPlace] = await Promise.all([
		readSeats(tx, firestore, mainId),
		tx.get(refs.from),
		tx.get(refs.held),
		tx.get(claimRef),
		readRights(tx, firestore, press),
		tx.getAll(...docs.map(({ ref }) => ref)),
		tx.get(placeRef(firestore, mainId, heldUid)),
	]);
	const { game, tables } = seats;
	const claim = claimSnap.data() as ClassSeatClaim | undefined;
	const isWaiting = claim?.status === 'pending';
	if (answersClaim && !isWaiting) {
		throw new ClassroomError(
			'failed-precondition',
			'This request was answered already',
			'seat-claim-resolved',
		);
	}
	if (game.status === NEEDS_GAME_STATUS.ended) return NEEDS_REFUSAL.notLive;
	if (answersClaim && claim?.fullName !== claimName) return NEEDS_REFUSAL.noMatch;
	const from = fromSnap.data() as StatementSubscription | undefined;
	const held = heldSnap.data() as StatementSubscription | undefined;
	// Only a student of this very lesson, under a name, and never the teacher.
	if (fromUid === heldUid || from?.role !== Role.member || !held || !isNamedStudent(held)) {
		return NEEDS_REFUSAL.noMatch;
	}
	if (isWorking(game)) return NEEDS_REFUSAL.notNow;

	const next = takePlace(tables, { fromUid, heldUid, now });
	const tableId = next.find(({ memberUids }) => memberUids.includes(fromUid))?.tableId;
	// While students open the groups, a group that empties is gone, and its code with it.
	const isOpening = opensGroups(game.plan) && game.plan.steps[game.stepIndex]?.type === 'seating';
	const kept = isOpening ? next.filter(({ memberUids }) => memberUids.length > 0) : next;
	writeSeats(tx, firestore, seats, kept, now);
	moveSubscriptions(tx, refs, held, tableId, now);
	docs.forEach(({ ref, to, field }, i) => {
		const data = owned[i].data();
		if (!data) return;
		tx.set(to, { ...data, [field]: fromUid });
		tx.delete(ref);
	});
	tx.delete(
		firestore.collection(CLASS_AWAY_MARKS_COLLECTION).doc(needsStudentDocId(mainId, heldUid)),
	);
	moveRights(tx, rights, press);
	handOverPlace(tx, firestore, press, sinceOf(heldPlace.data()));
	tx.set(nameClaimRef(firestore, mainId, nameKeyOf(held)), {
		mainId,
		uid: fromUid,
		lastUpdate: now,
	});
	if (isWaiting) tx.update(claimRef, { status: 'approved', resolvedAt: now, lastUpdate: now });

	return null;
}

/** Other phones that asked to be this same student: the place is settled. */
async function denyRivals(
	firestore: Firestore,
	{ mainId, fromUid, now }: ReturnPress,
	names: ReadonlySet<string>,
): Promise<void> {
	const all = await firestore
		.collection(CLASS_SEAT_CLAIMS_COLLECTION)
		.where('mainId', '==', mainId)
		.get();
	const rivals = all.docs.filter((doc) => {
		const claim = doc.data() as ClassSeatClaim;

		return (
			claim.status === 'pending' &&
			claim.seatId === '' &&
			claim.requesterUid !== fromUid &&
			names.has(tableAssignmentNameKey(claim.fullName))
		);
	});
	await Promise.all(
		rivals.map((doc) => doc.ref.update({ status: 'denied', resolvedAt: now, lastUpdate: now })),
	);
}

/** What the class is owed after the move: the other requests, a set to rate, the count. */
async function settle(firestore: Firestore, press: ReturnPress): Promise<void> {
	const { mainId, fromUid, now } = press;
	const [sub, claim] = await Promise.all([
		subscriptionRef(firestore, mainId, fromUid).get(),
		seatClaimRef(firestore, fromUid, mainId).get(),
	]);
	const asked = (claim.data() as ClassSeatClaim | undefined)?.fullName ?? '';
	const names = new Set(
		[nameKeyOf(sub.data() as StatementSubscription), tableAssignmentNameKey(asked)].filter(Boolean),
	);
	await denyRivals(firestore, press, names);
	await dealToNewcomer(firestore, mainId, fromUid, now);
	await seatAtRating(firestore, mainId, fromUid, now);
	await updateClassStudentCount(firestore, mainId);
}

/** Null when everything moved, else why not. */
export async function returnStudent(
	firestore: Firestore,
	press: ReturnPress,
): Promise<NeedsRefusal | null> {
	const refusal = await firestore.runTransaction((tx) => moveInTransaction(tx, firestore, press));
	if (refusal) return refusal;
	try {
		await settle(firestore, press);
	} catch (error) {
		// The student is back; what failed here is made again by the class's next move.
		logError(error, {
			operation: 'classroom.returnStudent.settle',
			userId: press.fromUid,
			statementId: press.mainId,
		});
	}

	return null;
}
