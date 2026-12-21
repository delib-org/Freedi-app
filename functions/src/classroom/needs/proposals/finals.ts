import type { Firestore } from 'firebase-admin/firestore';
import type { ClassGroupProposal, ClassNeedsGame } from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import { logError } from '../../../utils/errorHandling';
import { writeLanguageFlag } from '../../languageFlags';
import { LANGUAGE_DEADLINE_MS, verdictOf } from '../language';
import type { LanguageCheck } from '../language';
import { proposalFormOf } from '../seams/resolve';
import { readGame } from '../seats/seatStore';
import { checkBody } from './checkBody';
import { coverageOfSent, isInPlay, proposalRef, readProposals, writeSent } from './proposalStore';

/** The time to write is over: what each group has is its proposal. */

/** A group that never sent takes part with its draft, when the draft could have been sent. */
export function draftToTake(
	game: Pick<ClassNeedsGame, 'plan'>,
	{ sent, draft }: ClassGroupProposal,
) {
	if (sent || !draft) return null;
	const parsed = proposalFormOf(game).parse(draft, game.plan.rules);

	return parsed.ok ? parsed.body : null;
}

async function takeDraft(
	firestore: Firestore,
	game: ClassNeedsGame,
	proposal: ClassGroupProposal,
	now: number,
	check: LanguageCheck,
): Promise<void> {
	const { mainId } = game;
	const { tableId, draftBy = '' } = proposal;
	const body = draftToTake(game, proposal);
	if (!body) return;
	const form = proposalFormOf(game);
	const text = form.textToModerate(body);
	const verdict = await verdictOf(check, text, LANGUAGE_DEADLINE_MS);
	if (verdict === 'offensive') {
		await writeLanguageFlag(firestore, {
			mainId,
			uid: draftBy,
			kind: 'proposal',
			text,
			maxLength: form.maxChars,
			now,
		});

		return;
	}
	await firestore.runTransaction(async (tx) => {
		const [latest, snap] = await Promise.all([
			readGame(tx, firestore, mainId),
			tx.get(proposalRef(firestore, tableId)),
		]);
		const current = snap.data() as ClassGroupProposal | undefined;
		if (!current || current.sent) return;
		writeSent(tx, firestore, latest, current, {
			tableId,
			body,
			sentBy: draftBy,
			unchecked: verdict === 'unchecked',
			now,
		});
	});
}

export async function takeDrafts(
	firestore: Firestore,
	game: ClassNeedsGame,
	now: number,
	check: LanguageCheck = checkLanguage,
): Promise<void> {
	const proposals = await readProposals(firestore, game.mainId);
	await Promise.all(proposals.map((proposal) => takeDraft(firestore, game, proposal, now, check)));
}

/** Every proposal in play gets its coverage. One the AI cannot answer now stays without. */
export async function checkFinals(
	firestore: Firestore,
	game: ClassNeedsGame,
	now: number,
): Promise<void> {
	const proposals = (await readProposals(firestore, game.mainId)).filter(isInPlay);
	await Promise.all(
		proposals
			.filter((proposal) => !coverageOfSent(proposal, game.needsVersion))
			.map(async ({ tableId, sent: { body } }) => {
				try {
					await checkBody(firestore, game, { tableId, body, now });
				} catch (error) {
					logError(error, {
						operation: 'classroom.needs.checkFinals',
						statementId: game.mainId,
						metadata: { tableId },
					});
				}
			}),
	);
}
