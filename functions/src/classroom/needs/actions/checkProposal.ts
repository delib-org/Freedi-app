import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type { ClassNeedsCheckResponse } from '@freedi/shared-types';
import { checkBody } from '../proposals/checkBody';
import { proposalFormOf } from '../seams/resolve';
import { gameOfMember, whyNotWriting } from './groupAtWork';
import type { GroupPress } from './groupAtWork';

/** A group asks which of the class's needs its text answers. Any member may ask. */
export async function checkGroupProposal(
	firestore: Firestore,
	press: GroupPress,
	raw: unknown,
): Promise<ClassNeedsCheckResponse> {
	const game = await gameOfMember(firestore, press);
	const refusal = whyNotWriting(game);
	if (refusal) return { ok: false, reason: refusal };
	const parsed = proposalFormOf(game).parse(raw, game.plan.rules);
	if (!parsed.ok) return { ok: false, reason: parsed.problem };
	const coverage = await checkBody(firestore, game, {
		tableId: press.tableId,
		body: parsed.body,
		now: press.now(),
	});

	return coverage
		? { ok: true, seq: game.seq, coverage }
		: { ok: false, reason: NEEDS_REFUSAL.checkFailed };
}
