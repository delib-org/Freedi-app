import m from 'mithril';
import { CLASS_GROUP_PROPOSALS_COLLECTION } from '@freedi/shared-types';
import type { ClassGroupProposal } from '@freedi/shared-types';
import { collection, db, query, where } from '../firebase';
import type { Unsubscribe } from '../firebase';
import { CLASS_LISTENER_KINDS, resilientOnSnapshot } from '../resilientListeners';

/** Every group's proposal, live, for the teacher only: a group reads its own. */

/** `null` until they are read. */
export const groupProposals: { all: ClassGroupProposal[] | null } = { all: null };

export function watchGroupProposals(mainId: string): Unsubscribe {
	groupProposals.all = null;
	const stop = resilientOnSnapshot(
		CLASS_LISTENER_KINDS.groupProposals,
		query(collection(db, CLASS_GROUP_PROPOSALS_COLLECTION), where('mainId', '==', mainId)),
		(snap) => {
			groupProposals.all = snap.docs.map((found) => found.data() as ClassGroupProposal);
			m.redraw();
		},
	);

	return () => {
		stop();
		groupProposals.all = null;
	};
}

export const proposalOf = (tableId: string): ClassGroupProposal | undefined =>
	groupProposals.all?.find((proposal) => proposal.tableId === tableId);
