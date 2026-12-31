import m from 'mithril';
import { CLASS_SEAT_CLAIMS_COLLECTION, classSeatClaimId } from '@freedi/shared-types';
import type { ClassResolveSeatClaimRequest, ClassSeatClaim } from '@freedi/shared-types';
import { collection, db, doc, query, where } from '../firebase';
import type { Unsubscribe } from '../firebase';
import { resilientOnSnapshot } from '../resilientListeners';
import { classResolveSeatClaim } from './api';
import { refusalReason } from './turnMoment';

/**
 * "It's me" requests (audit S1), both ends. A name alone never moves a seated
 * student: the press files a `ClassSeatClaim` (server-written), the student
 * waits, the teacher approves or denies on the console.
 */

/** The requests still waiting for the teacher, oldest first. */
export function pendingClaims(claims: readonly ClassSeatClaim[]): ClassSeatClaim[] {
	return claims.filter((c) => c.status === 'pending').sort((a, b) => a.createdAt - b.createdAt);
}

// ---- the teacher's console --------------------------------------------------------

export const seatClaimState: { claims: ClassSeatClaim[]; busy: Set<string>; failed: boolean } = {
	claims: [],
	busy: new Set<string>(),
	failed: false,
};

/** The lesson's requests, for the console; returns its stop. */
export function watchSeatClaims(mainId: string): Unsubscribe {
	seatClaimState.claims = [];
	seatClaimState.busy = new Set<string>();
	const stop = resilientOnSnapshot(
		`classSeatClaims:${mainId}`,
		query(collection(db, CLASS_SEAT_CLAIMS_COLLECTION), where('mainId', '==', mainId)),
		(snap) => {
			seatClaimState.claims = snap.docs.map((d) => d.data() as ClassSeatClaim);
			m.redraw();
		},
		(error) =>
			console.error(
				'[SeatClaims] listener error',
				{ operation: 'seatClaims.watch', mainId },
				error,
			),
	);

	return () => {
		stop();
		seatClaimState.claims = [];
	};
}

/** While the server mixes or deals, a return waits: it is asked again. */
export const BUSY_RETRY_MS = 2_000;
export const BUSY_TRIES = 30;

export const isStillWorking = (): Promise<void> =>
	new Promise((done) => setTimeout(done, BUSY_RETRY_MS));

async function resolve(req: ClassResolveSeatClaimRequest): Promise<void> {
	for (let tries = 1; ; tries++) {
		try {
			await classResolveSeatClaim(req);

			return;
		} catch (error) {
			if (refusalReason(error) !== 'not-now' || tries >= BUSY_TRIES) throw error;
			await isStillWorking();
		}
	}
}

/**
 * The teacher's answer; `heldUid`: in a needs game, the student she was shown, sent with the
 * name the request had then. The listener redraws the row; a failure shows one line.
 */
export async function answerSeatClaim(
	claim: ClassSeatClaim,
	approve: boolean,
	heldUid?: string,
): Promise<void> {
	seatClaimState.busy.add(claim.claimId);
	seatClaimState.failed = false;
	m.redraw();
	try {
		await resolve({
			mainId: claim.mainId,
			requesterUid: claim.requesterUid,
			approve,
			...(heldUid ? { heldUid, claimName: claim.fullName } : {}),
		});
	} catch (error) {
		seatClaimState.failed = true;
		console.error(
			'[SeatClaims] answer failed',
			{ operation: 'seatClaims.answer', mainId: claim.mainId, metadata: { approve } },
			error,
		);
	} finally {
		seatClaimState.busy.delete(claim.claimId);
		m.redraw();
	}
}

// ---- the student's waiting screen -------------------------------------------------

/** The caller's own request in this lesson (null when there is none). */
export function watchMySeatClaim(
	mainId: string,
	uid: string,
	onClaim: (claim: ClassSeatClaim | null) => void,
): Unsubscribe {
	return resilientOnSnapshot(
		`classSeatClaim:${mainId}`,
		doc(db, CLASS_SEAT_CLAIMS_COLLECTION, classSeatClaimId(uid, mainId)),
		(snap) => {
			onClaim(snap.exists() ? (snap.data() as ClassSeatClaim) : null);
		},
		(error) =>
			console.error(
				'[SeatClaims] own request listener error',
				{ operation: 'seatClaims.mine', mainId },
				error,
			),
	);
}
