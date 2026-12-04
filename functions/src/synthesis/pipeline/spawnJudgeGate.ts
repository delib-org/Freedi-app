import { logger } from 'firebase-functions';
import type { Statement } from '@freedi/shared-types';
import { judgeSemanticEquivalenceCached } from '../../services/verdict-cache-service';
import { recordLiveSynthEvent } from '../liveSynth/auditLog';

interface SpawnJudgeInput {
	option: Statement;
	sibling: Statement;
	similarity: number;
	parentId: string;
	triggerSource: string;
}

/**
 * Stage 2 gate: the equivalence judge decides "are these the same proposal?"
 * BEFORE the writer is consulted. Cosine only nominated this pair.
 *
 * Fail-CLOSED: any verdict other than 'same', an empty result, or a thrown
 * error refuses this pairing for this pass. A refusal is not a failed spawn -
 * the caller must NOT re-queue it; the revisit sweep offers the pair again.
 *
 * The refusal is written to the audit log so an auditor can tell "never
 * compared" from "compared and refused".
 */
export async function judgeAllowsSpawn(input: SpawnJudgeInput): Promise<boolean> {
	const { option, sibling, similarity, parentId, triggerSource } = input;
	const verdicts = await judgeSemanticEquivalenceCached([
		{
			pairId: `${option.statementId}|${sibling.statementId}`,
			textA: option.statement ?? '',
			textB: sibling.statement ?? '',
		},
	]).catch(() => []);
	const verdict = verdicts[0]?.verdict ?? 'judge-error';
	if (verdict === 'same') return true;

	logger.info('synthesis.pipeline.spawn.judgeRefused', {
		optionId: option.statementId,
		siblingId: sibling.statementId,
		similarity: Number(similarity.toFixed(3)),
		verdict,
	});
	await recordLiveSynthEvent({
		action: 'spawn-refused',
		// No cluster exists for a refused spawn; the pair is identified below.
		clusterId: '',
		optionId: option.statementId,
		reason: `equivalence judge answered '${verdict}' at cosine=${similarity.toFixed(3)}; no spawn`,
		newState: { siblingId: sibling.statementId, verdict, similarity },
		triggerSource,
		parentStatementId: parentId,
	});

	return false;
}
