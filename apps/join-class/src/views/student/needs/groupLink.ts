import { opensGroups } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { needsStore } from '@/lib/needs/gameListeners';
import { pressGroup, sayOfGroups } from '@/lib/needs/groupPress';

/**
 * A phone that came in through a group's QR (`/m/:mid?group=1234`) joins that group. The code
 * stays in the address through the name form, a reload and a pause, and leaves it once the
 * server answered, so that a reload never joins again a group the student left.
 */

const PARAM = 'group';
const RETRY_MS = 3_000;
/** Then it is left to the student; the code stays in the address for a reload. */
const MAX_TRIES = 5;

let waitsUntil = 0;
let failures = 0;

export function invitedCode(): string | null {
	return new URLSearchParams(window.location.search).get(PARAM);
}

function forgetCode(): void {
	const url = new URL(window.location.href);
	url.searchParams.delete(PARAM);
	window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
}

async function join(mainId: string, groupCode: string): Promise<void> {
	const result = await pressGroup({ action: 'joinGroup', mainId, groupCode });
	if (result === 'done') {
		failures = 0;

		return forgetCode();
	}
	if (result === 'failed') failures++;
	waitsUntil = Date.now() + RETRY_MS;
}

/** Called whenever the game screen is drawn; does nothing without a code in the address. */
export function followGroupLink(game: ClassNeedsGame): void {
	const code = invitedCode();
	// The copy kept on the phone may be an old one: only the server's word counts.
	if (!code || !needsStore.live || game.status !== 'live') return;
	if (!opensGroups(game.plan)) return forgetCode();
	const dividing = game.plan.steps.findIndex(({ type }) => type === 'seating');
	if (game.stepIndex < dividing) return;
	if (game.stepIndex > dividing) {
		sayOfGroups('needs.group.refused_over');

		return forgetCode();
	}
	const waits = Date.now() < waitsUntil || failures >= MAX_TRIES;
	if (!classState.mySubscription || waits) return;
	void join(game.mainId, code);
}
