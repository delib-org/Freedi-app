import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { changeGame } from '../engine/gameRef';

/** What a press finds: its place was opened a moment ago by the same press, or it is out of turn. */
const ALREADY_OPEN = 'already-open';

/** Opens the next place of the podium for the whole class: one press, one place. */
export async function revealPlace(
	firestore: Firestore,
	{ mainId, now }: { mainId: string; now: number },
	place: number,
): Promise<ClassNeedsResponse> {
	const result = await changeGame<string>(firestore, mainId, now, ({ podium, results }) => {
		if (!podium || !results) return { refusal: NEEDS_REFUSAL.notNow };
		if (place === podium.from) return { refusal: ALREADY_OPEN };

		// The next place may be two lower: proposals that share a place push the next one down.
		return place >= 1 && place < podium.from
			? { change: { podium: { from: place, at: now } } }
			: { refusal: NEEDS_REFUSAL.notNow };
	});
	if (!result.game) throw new ClassroomError('not-found', 'Game not found');
	if (result.changed || result.refusal === ALREADY_OPEN) return { ok: true, seq: result.game.seq };

	return { ok: false, reason: result.refusal };
}
