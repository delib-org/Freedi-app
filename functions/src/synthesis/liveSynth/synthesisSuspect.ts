import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { Collections, type Statement } from '@freedi/shared-types';
import { recordLiveSynthEvent } from './auditLog';

/**
 * Detection only. When the synthesis writer refuses to regenerate a group's
 * text, it is telling us the current members may no longer be one proposal -
 * the only such signal in the system. It used to be logged and thrown away.
 * It is now kept on the group as `synthesisSuspect` and in the audit log.
 *
 * Nothing here removes members, dissolves the group or touches its text:
 * automatic splitting is out of scope. There is no admin surface for
 * `_liveSynthCandidates` to list flagged groups in, so the flag stays on the
 * cluster document for a script or a future UI to read.
 */

interface SuspectInput {
	cluster: Statement;
	clusterId: string;
	memberCount: number;
	reason: string;
	splitProposal?: string[][];
}

export async function markSynthesisSuspect(input: SuspectInput): Promise<void> {
	const { cluster, clusterId, memberCount, reason, splitProposal } = input;
	const at = Date.now();
	try {
		await getFirestore()
			.collection(Collections.statements)
			.doc(clusterId)
			.update({
				synthesisSuspect: {
					at,
					reason,
					memberCount,
					// Firestore cannot store an array directly inside an array, so each
					// proposed sub-group is wrapped as { ids }. The key is only present
					// when the writer gave a proposal (Firestore rejects `undefined`).
					...(splitProposal && splitProposal.length > 0
						? { splitProposal: splitProposal.map((ids) => ({ ids })) }
						: {}),
				},
			});
	} catch (error) {
		logger.warn('recomputeSynthCluster: could not write synthesisSuspect (non-fatal)', {
			clusterId,
			error: error instanceof Error ? error.message : String(error),
		});
	}
	await recordLiveSynthEvent({
		action: 'regen-refused',
		clusterId,
		reason,
		prevState: { statement: cluster.statement },
		newState: { memberCount, splitProposalGroups: splitProposal?.length ?? 0 },
		triggerSource: 'clusterRecompute:title-regen',
		parentStatementId: cluster.parentId,
	});
}

/** Fields to merge into a successful regeneration's update so the flag clears. */
export function clearSuspectFields(cluster: Statement): { synthesisSuspect?: FieldValue } {
	return cluster.synthesisSuspect ? { synthesisSuspect: FieldValue.delete() } : {};
}
