import type { DocumentReference, Query, Firestore, Transaction } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { CLASS_GROUP_PROPOSALS_COLLECTION, isReturned } from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	Coverage,
	ProposalBody,
	SentProposal,
} from '@freedi/shared-types';
import { needsGameRef } from '../engine/gameRef';
import { proposalFormOf } from '../seams/resolve';

/** What each group writes, and the version it sent. */

export const proposalRef = (firestore: Firestore, tableId: string): DocumentReference =>
	firestore.collection(CLASS_GROUP_PROPOSALS_COLLECTION).doc(tableId);

export const proposalsOf = (firestore: Firestore, mainId: string): Query =>
	firestore.collection(CLASS_GROUP_PROPOSALS_COLLECTION).where('mainId', '==', mainId);

export async function readProposals(
	firestore: Firestore,
	mainId: string,
): Promise<ClassGroupProposal[]> {
	const { docs } = await proposalsOf(firestore, mainId).get();

	return docs.map((doc) => doc.data() as ClassGroupProposal);
}

export type SentGroupProposal = ClassGroupProposal & { sent: SentProposal };

/**
 * Sent and not hidden: a hidden proposal is as if it was never sent. In a game that rates, a
 * text the entry check returned ("not a proposal yet") is not in play either.
 */
export const isInPlay = (proposal: ClassGroupProposal): proposal is SentGroupProposal =>
	proposal.sent !== undefined && proposal.hiddenAt === undefined && !isReturned(proposal);

export interface NewVersion {
	tableId: string;
	body: ProposalBody;
	sentBy: string;
	unchecked: boolean;
	now: number;
}

/**
 * Keeps a body as the group's sent version, and tells the class that it was sent. The game and
 * the proposal are read in the caller's transaction. The same body again is no new version.
 */
export function writeSent(
	tx: Transaction,
	firestore: Firestore,
	game: ClassNeedsGame,
	proposal: ClassGroupProposal | undefined,
	{ tableId, body, sentBy, unchecked, now }: NewVersion,
): void {
	const hash = proposalFormOf(game).hashOf(body);
	if (proposal?.sent?.hash === hash) return;
	const version = (proposal?.sent?.version ?? 0) + 1;
	const sent: SentProposal = { body, version, sentAt: now, sentBy, hash };
	tx.set(
		proposalRef(firestore, tableId),
		{
			mainId: game.mainId,
			tableId,
			sent,
			uncheckedAt: unchecked ? now : FieldValue.delete(),
			unsent: FieldValue.delete(),
		},
		{ mergeFields: ['mainId', 'tableId', 'sent', 'uncheckedAt', 'unsent'] },
	);
	tx.update(needsGameRef(firestore, game.mainId), {
		sent: { ...game.sent, [tableId]: { sentAt: now, version } },
		updatedAt: now,
	});
}

/** The needs the sent version answers, or null while it was not checked against these needs. */
export function coverageOfSent(
	{ sent, check }: ClassGroupProposal,
	needsVersion: number,
): Coverage | null {
	return sent && check && check.hash === sent.hash && check.needsVersion === needsVersion
		? check.coverage
		: null;
}
