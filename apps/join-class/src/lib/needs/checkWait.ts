import m from 'mithril';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { captureException } from '../sentry';

/**
 * One phone waiting for a check of the group's proposal. The wait has a limit of its own, so a
 * dead connection never leaves the button on "checking", and it ends by itself when the answer
 * comes on the live doc. A call that was given up on says nothing any more.
 */

export const CHECK_WAIT_MS = 15_000;

const PROBLEM = {
	failed: 'needs.ours.check_failed',
	noAnswer: 'needs.ours.check_no_answer',
	offline: 'needs.net.offline',
} as const;

type Problem = (typeof PROBLEM)[keyof typeof PROBLEM];

export interface CheckWait {
	isPending: () => boolean;
	/** What did not work, as an i18n key. */
	problem: () => Problem | null;
	/** `answeredAt`: when the check on the live doc was made, as it is at the press. */
	press: (call: () => Promise<ClassNeedsResponse>, answeredAt: number | undefined) => void;
	/** `answeredAt` of the check of the text on screen, undefined while it has none. */
	settle: (answeredAt: number | undefined) => void;
	/** The text changed: what did not work was about the old one. */
	changed: () => void;
	close: () => void;
}

const isOffline = (): boolean => typeof navigator !== 'undefined' && navigator.onLine === false;

export function createCheckWait(mainId: string): CheckWait {
	/** The call that is waited for; a number, so an older one knows it was given up on. */
	let waitingFor: number | null = null;
	let calls = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let problem: Problem | null = null;
	let before: number | undefined;

	function end(said: Problem | null): void {
		clearTimeout(timer);
		waitingFor = null;
		problem = said;
	}

	async function ask(call: () => Promise<ClassNeedsResponse>, mine: number): Promise<void> {
		let said: Problem | null;
		try {
			said = (await call()).ok ? null : PROBLEM.failed;
		} catch (error) {
			captureException(error, { operation: 'needsProposal.check', mainId });
			said = PROBLEM.failed;
		}
		if (waitingFor !== mine) return;
		end(said);
		m.redraw();
	}

	return {
		isPending: () => waitingFor !== null,
		problem: () => problem,
		press(call, answeredAt) {
			if (waitingFor !== null) return;
			if (isOffline()) {
				problem = PROBLEM.offline;

				return;
			}
			before = answeredAt;
			problem = null;
			calls += 1;
			const mine = calls;
			waitingFor = mine;
			timer = setTimeout(() => {
				end(PROBLEM.noAnswer);
				m.redraw();
			}, CHECK_WAIT_MS);
			void ask(call, mine);
		},
		settle(answeredAt) {
			const isNewAnswer = answeredAt !== undefined && answeredAt !== before;
			if (isNewAnswer && (waitingFor !== null || problem !== null)) end(null);
			else if (waitingFor !== null && isOffline()) end(PROBLEM.offline);
			else if (problem === PROBLEM.offline && !isOffline()) problem = null;
		},
		changed() {
			problem = null;
		},
		close() {
			end(null);
		},
	};
}
