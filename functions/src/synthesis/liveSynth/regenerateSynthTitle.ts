import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { Collections, type Statement } from '@freedi/shared-types';
import {
	generateSynthesizedProposal,
	mapStatementToWithEvaluation,
} from '../../services/integration-ai-service';
import { embeddingCache } from '../../services/embedding-cache-service';
import { embeddingService } from '../../services/embedding-service';
import { readClaimFields } from '../../services/claim-registry-service';
import { applyClaimTextChange } from '../consolidation/claimMutation';
import { clearSuspectFields, markSynthesisSuspect } from './synthesisSuspect';

// Lazy so unit tests can mock firebase-admin.
function db() {
	return getFirestore();
}

/**
 * Synth-only: regenerate the AI-authored title/description to reflect the
 * current member set, then re-embed the cluster so future vector searches
 * use the fresh text. Topic clusters don't refresh — their label is
 * intentionally stable.
 *
 * Idempotent: short-circuits when `lastTitleRegeneratedMembers` already
 * equals the current member count. Fail-open: if the LLM refuses or the
 * call throws, we keep the existing title and continue (logged, not
 * thrown). The next member arrival will re-attempt the regen.
 */
export async function maybeRegenerateSynthTitle(
	cluster: Statement,
	clusterId: string,
): Promise<boolean> {
	const flags = cluster as Statement & {
		lastTitleRegeneratedMembers?: number;
	};
	if (cluster.derivedByPipeline !== 'synthesis') {
		// Topic clusters don't refresh their label.
		return false;
	}
	const members = cluster.integratedOptions ?? [];
	if (members.length < 2) return false;
	if (flags.lastTitleRegeneratedMembers === members.length) return false;

	// Fetch member option docs in one round-trip via getAll.
	const memberRefs = members.map((id) => db().collection(Collections.statements).doc(id));
	const memberSnaps = await db().getAll(...memberRefs);
	const memberStatements = memberSnaps.filter((s) => s.exists).map((s) => s.data() as Statement);
	if (memberStatements.length < 2) return false;

	// Use the parent question as context, matching the spawn-path prompt.
	const parentSnap = await db().collection(Collections.statements).doc(cluster.parentId).get();
	const questionContext = parentSnap.exists
		? (parentSnap.data() as Statement).statement || cluster.parentId
		: cluster.parentId;

	let proposal: Awaited<ReturnType<typeof generateSynthesizedProposal>>;
	try {
		proposal = await generateSynthesizedProposal(
			memberStatements.map(mapStatementToWithEvaluation),
			questionContext,
			{ parentId: cluster.parentId },
		);
	} catch (error) {
		logger.warn('recomputeSynthCluster: title regen LLM failed; keeping current title', {
			clusterId,
			error: error instanceof Error ? error.message : String(error),
		});

		return false;
	}

	if (proposal.failed === true) {
		// A failed writer call must never rewrite the title. Keep it and do NOT
		// stamp lastTitleRegeneratedMembers, so the next recompute retries.
		logger.warn('recomputeSynthCluster: title regen writer failed; keeping current title', {
			clusterId,
			reason: proposal.reason,
		});

		return false;
	}

	if (proposal.cannotSynthesize === true) {
		// LLM judges the current member set can no longer synthesize. Keep the
		// existing title (it's the best we have), and KEEP THE SIGNAL: it is the
		// only sign that a group may hold a wrong member. Detection only - the
		// members and the group stay as they are.
		logger.info('recomputeSynthCluster: cannotSynthesize on regen; preserving title', {
			clusterId,
			memberCount: memberStatements.length,
			reason: proposal.reason,
		});
		await markSynthesisSuspect({
			cluster,
			clusterId,
			memberCount: memberStatements.length,
			reason: proposal.reason,
			splitProposal: proposal.splitProposal,
		});

		return false;
	}

	const now = Date.now();
	try {
		await db()
			.collection(Collections.statements)
			.doc(clusterId)
			.update({
				statement: proposal.title,
				description: proposal.description ?? '',
				lastTitleRegeneratedMembers: memberStatements.length,
				lastTitleRegeneratedAt: now,
				lastUpdate: now,
				// A successful regeneration means the members synthesize again.
				...clearSuspectFields(cluster),
			});
	} catch (error) {
		logger.warn('recomputeSynthCluster: title-update write failed', {
			clusterId,
			error: error instanceof Error ? error.message : String(error),
		});

		return false;
	}

	// Claim-registry mutation protocol: the regenerated title IS the cluster's
	// canonical claim on registry questions. Classify how the meaning moved;
	// narrow/different triggers a batched member re-validation and detached
	// members auto-reprocess (docs/architecture/CLAIM_REGISTRY.md §3).
	if (readClaimFields(cluster) !== null) {
		try {
			const mutation = await applyClaimTextChange({
				cluster,
				newClaim: proposal.title,
				newExplanation: proposal.description ?? '',
				triggerSource: 'clusterRecompute:title-regen',
			});
			if (mutation.change !== 'none') {
				logger.info('recomputeSynthCluster: claim mutation applied', {
					clusterId,
					change: mutation.change,
					detachedCount: mutation.detachedIds.length,
				});
			}
		} catch (error) {
			logger.warn('recomputeSynthCluster: claim mutation failed (non-fatal)', {
				clusterId,
				error: error instanceof Error ? error.message : String(error),
			});
		}
	}

	// Re-embed the synth so future neighbor queries use the fresh title.
	// Without this, the cluster keeps matching by its founding-pair
	// embedding even though its display text has moved on.
	try {
		const newEmbedding = await embeddingService.generateEmbedding(
			proposal.title,
			cluster.parentId,
			{
				parentId: cluster.parentId,
			},
		);
		await embeddingCache.saveEmbedding(
			clusterId,
			newEmbedding.embedding,
			cluster.parentId,
			proposal.title,
			undefined,
			newEmbedding.model,
		);
	} catch (error) {
		logger.warn('recomputeSynthCluster: re-embed after title regen failed', {
			clusterId,
			error: error instanceof Error ? error.message : String(error),
		});
		// Non-fatal — title is written; embedding will lag until next regen.
	}

	logger.info('recomputeSynthCluster: title regenerated', {
		clusterId,
		memberCount: memberStatements.length,
		titlePreview: proposal.title.substring(0, 80),
	});

	return true;
}
