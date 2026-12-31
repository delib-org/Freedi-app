import m from 'mithril';
import { everyChange } from '@/components/needs/tick';
import { serverNow } from '@/lib/classroom/serverClock';
import { playDrumRoll } from '@/lib/drumRoll';
import { needsStore } from '@/lib/needs/gameListeners';
import { ROLL_MS, revealOf } from '@/lib/needs/podiumReveal';

const placeOpen = (): number | undefined => needsStore.game?.podium?.from;
const placeRolling = (): number | undefined =>
	needsStore.game ? revealOf(needsStore.game, serverNow()).rolling?.place : undefined;

/**
 * The drums of the big screen, and the redraw when they end: no message comes at that moment.
 * `onOpen` runs before them. Only for a press seen here: a screen that opens in the middle stays
 * quiet. Returns the stop.
 */
export function watchPodium(onOpen: () => void): () => void {
	let before = placeOpen();

	return everyChange(
		() => `${placeOpen()}:${placeRolling()}`,
		() => {
			const now = placeOpen();
			const rolling = placeRolling();
			const isPress = before !== undefined && now !== undefined && now < before;
			before = now;
			if (isPress && rolling !== undefined) {
				onOpen();
				const at = needsStore.game?.podium?.at ?? 0;
				playDrumRoll(at + ROLL_MS - serverNow(), rolling === 1);
			}
			m.redraw();
		},
	);
}
