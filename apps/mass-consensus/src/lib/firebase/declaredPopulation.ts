import { Collections, resolveStakeholderCount } from '@freedi/shared-types';
import type { StakeholderScope } from '@freedi/shared-types';
import { getFirestoreAdmin } from './admin';
import { logError } from '@/lib/utils/errorHandling';

type QuestionScope = StakeholderScope & { statementId: string; topParentId?: string };

/**
 * The N a human declared for a question: the same walk the consensus score
 * uses (resolveStakeholderCount: the question, then its top group), declared
 * values only. Reads the top group once; none when the question is its own
 * top or already declares N.
 *
 * Undefined means the group size is not defined. A failed lookup is logged and
 * also answers undefined, so a text that only needs N for its wording is still
 * written.
 */
export async function getDeclaredPopulation(question: QuestionScope): Promise<number | undefined> {
  const own = resolveStakeholderCount(undefined, question, undefined).count;
  if (own !== undefined) return own;

  const topId = question.topParentId;
  if (!topId || topId === question.statementId) return undefined;

  try {
    const topDoc = await getFirestoreAdmin().collection(Collections.statements).doc(topId).get();

    return resolveStakeholderCount(
      undefined,
      question,
      topDoc.data() as StakeholderScope | undefined
    ).count;
  } catch (error) {
    logError(error, {
      operation: 'declaredPopulation.getDeclaredPopulation',
      questionId: question.statementId,
    });

    return undefined;
  }
}
