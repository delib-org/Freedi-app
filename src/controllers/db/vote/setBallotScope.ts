import { updateDoc } from 'firebase/firestore';
import { Statement } from '@freedi/shared-types';
import { createStatementRef, getCurrentTimestamp, updateTimestamp } from '@/utils/firebaseUtils';
import { logError } from '@/utils/errorHandling';
import { BallotScope, isVotingQuestion } from '@/helpers/ballot';

/** Sets which answers are on the ballot. Both stored fields move together, so they cannot disagree. */
export async function setBallotScopeToDB(statement: Statement, scope: BallotScope): Promise<void> {
	// A vote opened before this field existed: from now on, new answers join it.
	const needsStart =
		isVotingQuestion(statement) && statement.questionSettings?.votingStartedAt === undefined;

	try {
		await updateDoc(createStatementRef(statement.statementId), {
			'statementSettings.inVotingGetOnlyResults': scope === 'top',
			'statementSettings.votingOptionsSource':
				scope === 'positivelyEvaluated' ? 'positivelyEvaluated' : 'all',
			...(needsStart ? { 'questionSettings.votingStartedAt': getCurrentTimestamp() } : {}),
			...updateTimestamp(),
		});
	} catch (error) {
		logError(error, {
			operation: 'vote.setBallotScope.setBallotScopeToDB',
			statementId: statement.statementId,
			metadata: { scope },
		});
		throw error;
	}
}
