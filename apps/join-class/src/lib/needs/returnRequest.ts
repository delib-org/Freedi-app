import m from 'mithril';
import type { ClassSeatClaim } from '@freedi/shared-types';
import { classNeedsStudent } from '@/lib/needs/api';
import { watchMySeatClaim } from '@/lib/classroom/seatClaims';
import { captureException } from '@/lib/sentry';
import { getUserState } from '@/lib/user';
import type { Unsubscribe } from '@/lib/firebase';

/**
 * A student's request to go on from a new device: sent once, then the phone follows its own
 * request until the teacher answers. Approval needs no step here: the subscription gets the
 * name and the group, and the screen follows it.
 */

export type ReturnState = 'none' | 'waiting' | 'denied' | 'approved';

export interface ReturnRequest {
	state: () => ReturnState;
	busy: () => boolean;
	failed: () => boolean;
	/** Resolves to the server's reason when it refused, or null when the request is in. */
	ask: (name: string) => Promise<string | null>;
	/** "I am someone else": this screen stops waiting for that request. */
	drop: () => void;
	stop: () => void;
}

export function watchReturnRequest(mainId: string): ReturnRequest {
	let claim: ClassSeatClaim | null = null;
	/** A request of this screen (or one still waiting when it opened) is followed to its answer. */
	let following = false;
	/** The request being followed was seen waiting: an older answer is not mistaken for it. */
	let wasPending = false;
	let busy = false;
	let failed = false;
	let stopClaim: Unsubscribe | undefined;
	const uid = getUserState().user?.uid;
	if (uid) {
		stopClaim = watchMySeatClaim(mainId, uid, (next) => {
			claim = next;
			if (next?.status === 'pending') {
				following = true;
				wasPending = true;
			}
			m.redraw();
		});
	}

	return {
		state: () => {
			if (!following) return 'none';

			if (claim?.status === 'approved' && wasPending) return 'approved';

			return claim?.status === 'denied' ? 'denied' : 'waiting';
		},
		busy: () => busy,
		failed: () => failed,
		ask: async (name) => {
			if (busy) return null;
			busy = true;
			failed = false;
			wasPending = claim?.status === 'pending';
			let reason: string | null = null;
			try {
				const answer = await classNeedsStudent({ action: 'askReturn', mainId, name });
				if (answer.ok) following = true;
				else reason = answer.reason;
			} catch (error) {
				failed = true;
				reason = 'failed';
				captureException(error, { operation: 'needs.askReturn' });
			}
			busy = false;
			m.redraw();

			return reason;
		},
		drop: () => {
			following = false;
		},
		stop: () => stopClaim?.(),
	};
}
