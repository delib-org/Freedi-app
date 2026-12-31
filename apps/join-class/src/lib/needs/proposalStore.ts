import { CLASS_GROUP_PROPOSALS_COLLECTION, textBody } from '@freedi/shared-types';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { classState } from '../classroom/classState';
import { serverNow } from '../classroom/serverClock';
import { db, doc, updateDoc } from '../firebase';
import { captureException } from '../sentry';
import { getUserState } from '../user';
import { classNeedsStudent } from './api';
import { needsStore } from './gameListeners';
import { reportUnlessOver } from './lateRefusal';

/** What a group does to its proposal. The holder of the pen writes the draft; the rest is the server's. */

export interface GroupKey {
	mainId: string;
	tableId: string;
}

/** Tells later whether this phone still holds the pen, at the same moment of the game. */
function watchTurn(tableId: string, uid: string): () => boolean {
	const { seq, status } = needsStore.game ?? {};

	return () =>
		needsStore.game?.seq === seq &&
		needsStore.game?.status === status &&
		classState.table?.tableId === tableId &&
		classState.table.writerUid === uid;
}

/**
 * Saves what is being written, for the whole group to see, with the earlier versions whoever
 * holds the pen next may go back to. The rules take it from the holder only, so a save that
 * crosses with the end of the turn is refused: that is no failure, and it is not reported.
 */
export async function saveDraft(
	{ mainId, tableId }: GroupKey,
	text: string,
	history: readonly string[],
): Promise<void> {
	const uid = getUserState().user?.uid;
	if (!uid) throw new Error('No signed-in student');
	const isSameTurn = watchTurn(tableId, uid);
	try {
		await updateDoc(doc(db, CLASS_GROUP_PROPOSALS_COLLECTION, tableId), {
			draft: textBody(text),
			draftAt: serverNow(),
			draftBy: uid,
			history: [...history],
		});
	} catch (error) {
		reportUnlessOver(error, isSameTurn, (failure) =>
			captureException(failure, { operation: 'needs.saveDraft', mainId }),
		);
		throw error;
	}
}

export const claimPen = (group: GroupKey): Promise<ClassNeedsResponse> =>
	classNeedsStudent({ action: 'claimPen', ...group });

export const releasePen = (group: GroupKey): Promise<ClassNeedsResponse> =>
	classNeedsStudent({ action: 'releasePen', ...group });

/** The holder's time is over. */
export const passPen = (group: GroupKey): Promise<ClassNeedsResponse> =>
	classNeedsStudent({ action: 'passPen', ...group });

/** Which needs the text answers. The answer reaches the whole group on the proposal's doc. */
export const checkProposal = (group: GroupKey, text: string): Promise<ClassNeedsResponse> =>
	classNeedsStudent({ action: 'check', ...group, body: textBody(text) });

export const sendProposal = (group: GroupKey, text: string): Promise<ClassNeedsResponse> =>
	classNeedsStudent({ action: 'send', ...group, body: textBody(text) });
