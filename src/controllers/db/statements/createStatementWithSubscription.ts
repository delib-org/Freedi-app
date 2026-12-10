import {
	Statement,
	QuestionType,
	Role,
	getStatementSubscriptionId,
	StatementType,
	Creator,
	Paragraph,
	EvaluationUI,
} from '@freedi/shared-types';
import { createStatement, setStatementToDB } from './setStatements';
import {
	deleteStatement,
	setStatement,
	setStatementSubscription,
} from '@/redux/statements/statementsSlice';
import { Dispatch } from '@reduxjs/toolkit';
import { setStatementSubscriptionToDB } from '@/controllers/db/subscriptions/setSubscriptions';
import { notificationService } from '@/services/notificationService';
import { validateStatementTypeHierarchy } from '@/controllers/general/helpers';
import { logStatementCreation } from '@/controllers/db/researchLogs/researchLogger';
import { announceAnswerPublished } from '@/controllers/db/subscriptions/answerPublished';

interface CreateStatementWithSubscriptionParams {
	newStatementParent: Statement | 'top';
	title: string;
	paragraphs?: Paragraph[];
	newStatement: Partial<Statement> | null;
	newStatementQuestionType: QuestionType;
	currentLanguage: string;
	user: Creator;
	dispatch: Dispatch;
	/**
	 * Resolve once the statement is written locally instead of after the server
	 * acknowledges it; the subscription is then written in the background too.
	 * Called if the server later rejects the statement (it is removed from the store).
	 */
	onServerWriteError?: (error: unknown) => void;
	/**
	 * Report a new answer (option under a question) so the notification-choices
	 * prompt can be raised. Default true. Pass false when the caller reports it
	 * itself after its own surface closed (the add flow), or when a host is
	 * seeding answers in bulk.
	 */
	announceAnswer?: boolean;
	/**
	 * The number of stakeholders the host declared while creating (a whole number
	 * from 1). Written with the statement as `evaluationSettings.targetPopulation`;
	 * absent writes nothing, so the statement inherits or stays open-population.
	 */
	stakeholderCount?: number;
}

/** A group has no evaluation settings of its own, and the schema requires `evaluationUI`. */
function declareStakeholderCount(statement: Statement, stakeholderCount: number): void {
	statement.evaluationSettings = {
		...statement.evaluationSettings,
		evaluationUI: statement.evaluationSettings?.evaluationUI ?? EvaluationUI.suggestions,
		targetPopulation: stakeholderCount,
	};
}

export async function createStatementWithSubscription({
	newStatementParent,
	title,
	paragraphs,
	newStatement,
	newStatementQuestionType,
	currentLanguage,
	user,
	dispatch,
	onServerWriteError,
	announceAnswer = true,
	stakeholderCount,
}: CreateStatementWithSubscriptionParams): Promise<string> {
	const statementType = newStatement?.statementType || StatementType.question;

	// Validate type hierarchy before creating the statement
	const validation = validateStatementTypeHierarchy(newStatementParent, statementType);
	if (!validation.allowed) {
		throw new Error(validation.reason || `Cannot create ${statementType} under this parent`);
	}

	const lang = newStatementQuestionType === QuestionType.massConsensus ? currentLanguage : '';

	const _newStatement: Statement | undefined = createStatement({
		parentStatement: newStatementParent,
		text: title,
		paragraphs,
		defaultLanguage: lang,
		statementType,
		questionType: newStatementQuestionType,
	});

	if (!_newStatement) throw new Error('Failed to create statement');

	// Carry over compound settings if creating a compound question
	if (newStatement?.questionSettings?.compoundSettings) {
		_newStatement.questionSettings = {
			..._newStatement.questionSettings,
			compoundSettings: newStatement.questionSettings.compoundSettings,
		};
	}

	if (stakeholderCount !== undefined && stakeholderCount > 0) {
		declareStakeholderCount(_newStatement, stakeholderCount);
	}

	// Immediately add to Redux with optimistic state
	const now = new Date().getTime();
	dispatch(setStatement(_newStatement));
	dispatch(
		setStatementSubscription({
			role: Role.admin,
			statement: _newStatement,
			statementsSubscribeId: getStatementSubscriptionId(_newStatement.statementId, user),
			statementId: _newStatement.statementId,
			user: {
				uid: user.uid,
				displayName: user.displayName || '',
				email: user.email || '',
				photoURL: user.photoURL || '',
			},
			lastUpdate: now,
			createdAt: now,
			userId: user?.uid || '',
		}),
	);

	// Then save to database in the background
	const result = await setStatementToDB({
		parentStatement: newStatementParent,
		statement: _newStatement,
		onServerWriteError: onServerWriteError
			? (error: unknown) => {
					dispatch(deleteStatement(_newStatement.statementId));
					onServerWriteError(error);
				}
			: undefined,
	});

	if (!result) {
		// Check browser console for detailed error from setStatementToDB
		throw new Error('Failed to save statement to database - check console for details');
	}

	const { statementId } = result;

	if (announceAnswer && statementType === StatementType.option) {
		announceAnswerPublished(dispatch, statementId, newStatementParent);
	}

	// Research logging
	logStatementCreation(statementId, _newStatement.parentId, _newStatement.topParentId);

	// Create subscription in Firestore with push notifications enabled if user has granted permission
	const subscriptionWrite = setStatementSubscriptionToDB({
		statement: _newStatement,
		creator: user,
		role: Role.admin,
		getInAppNotification: true,
		getEmailNotification: false,
		...notificationService.getPushSubscriptionFields(),
	});
	// setStatementSubscriptionToDB logs its own failures and never rejects.
	if (!onServerWriteError) await subscriptionWrite;

	return statementId;
}
