// Helpers
import { NavigateFunction } from 'react-router';
import { defaultStatementSettings } from './emptyStatementModel';
import { getEvaluations } from '@/controllers/db/evaluation/getEvaluation';
import {
	createStatement,
	resultsSettingsDefault,
	setStatementToDB,
	updateStatement,
} from '@/controllers/db/statements/setStatements';
import { getVoters } from '@/controllers/db/vote/getVotes';
import {
	StatementSettings,
	StatementType,
	Evaluation,
	Statement,
	Vote,
	Creator,
	Paragraph,
	evaluationType as EvalType,
} from '@freedi/shared-types';
import { Dispatch, SetStateAction } from 'react';
import { logError } from '@/utils/errorHandling';
import { isPhrasingHelpEnabled } from '@/helpers/phrasingHelpSetting';
import { store } from '@/redux/store';
import { announceAnswerPublished } from '@/controllers/db/subscriptions/answerPublished';
import { subscribeAuthorToAnswer } from '@/controllers/db/subscriptions/subscribeAuthorToAnswer';
import { setStatement } from '@/redux/statements/statementsSlice';

// Get users that voted on options in this statement
export async function handleGetVoters(
	parentId: string | undefined,
	setVoters: Dispatch<SetStateAction<Vote[]>>,
	setClicked: Dispatch<SetStateAction<boolean>>,
) {
	if (!parentId) return;
	const voters = await getVoters(parentId);
	setVoters(voters);
	setClicked(true);
}

//Get users that did not vote on options in this statement
export async function handleGetNonVoters(
	parentId: string | undefined,
	setNonVoters: Dispatch<SetStateAction<Vote[]>>,
	setClicked: Dispatch<SetStateAction<boolean>>,
) {
	if (!parentId) return;

	try {
		const voters = await getVoters(parentId);

		// Filter out users who haven't voted (those with no voter information)
		const nonVoters = voters.filter((voter) => !voter.voter);

		setNonVoters(nonVoters);

		setClicked(true);
	} catch (error) {
		logError(error, {
			operation: 'settings.statementSettingsCont.nonVoters',
			metadata: { message: 'Error fetching non-voters:' },
		});
	}
}

// Get users that evaluated on options in this statement
export async function handleGetEvaluators(
	parentId: string | undefined,
	setEvaluators: Dispatch<SetStateAction<Evaluation[]>>,
	setClicked: Dispatch<SetStateAction<boolean>>,
) {
	if (!parentId) return;
	const evaluators = await getEvaluations(parentId);
	setEvaluators(evaluators);
	setClicked(true);
}

interface SetNewStatementParams {
	navigate: NavigateFunction;
	statementId: string | undefined;
	statement: Statement;
	parentStatement?: Statement | 'top';
	statementType?: StatementType;
}

export async function setNewStatement({
	statementId,
	statement,
	parentStatement = 'top',
	statementType = StatementType.group,
}: SetNewStatementParams): Promise<Statement | undefined> {
	try {
		// If statement title is empty, don't save
		if (!statement.statement) return;

		const {
			hasChildren,
			resultsBy,
			numberOfResults,
			enableAddEvaluationOption,
			enableAddVotingOption,
			evaluationType,
			showEvaluation,
			membership,
		} = getSetStatementData(statement);

		// If no statementId, user is on AddStatement page
		if (!statementId) {
			const newStatement = createStatement({
				text: statement.statement,
				paragraphs: statement.paragraphs,
				statementType,
				parentStatement: 'top',
				resultsBy,
				numberOfResults,
				hasChildren,
				enableAddEvaluationOption,
				enableAddVotingOption,
				evaluationType,
				showEvaluation,
				membership,
			});

			if (!newStatement) throw new Error('newStatement had error in creating');

			await setStatementToDB({
				parentStatement: 'top',
				statement: newStatement,
			});

			return newStatement;
		}

		// If statementId, user is on Settings tab in statement page
		else {
			// update statement
			if (!statement) throw new Error('statement is undefined');

			const newStatement = updateStatement({
				statement,
				text: statement.statement,
				paragraphs: statement.paragraphs ?? [],
				resultsBy,
				numberOfResults,
				hasChildren,
				enableAddEvaluationOption,
				enableAddVotingOption,
				evaluationType,
				showEvaluation,
				membership,
			});
			if (!newStatement) throw new Error('newStatement had not been updated');

			await setStatementToDB({
				parentStatement,
				statement: newStatement,
			});

			return newStatement;
		}
	} catch (error) {
		logError(error, { operation: 'settings.statementSettingsCont.unknown' });

		return undefined;
	}
}

export const getStatementSettings = (statement: Statement) => {
	const statementSettings: StatementSettings =
		statement.statementSettings ?? defaultStatementSettings;

	return {
		enableAddEvaluationOption: Boolean(statementSettings.enableAddEvaluationOption),
		defaultLookForSimilarities: Boolean(statementSettings.defaultLookForSimilarities),
		enableAddVotingOption: Boolean(statementSettings.enableAddVotingOption),
		enhancedEvaluation: Boolean(statementSettings.enhancedEvaluation),
		evaluationType: statementSettings.evaluationType ?? EvalType.range,
		showEvaluation: Boolean(statementSettings.showEvaluation),
		subScreens: statementSettings.subScreens ?? [],
		inVotingGetOnlyResults: Boolean(statementSettings.inVotingGetOnlyResults),
		enableSimilaritiesSearch: Boolean(statementSettings.enableSimilaritiesSearch),
		enableNavigationalElements: Boolean(statementSettings.enableNavigationalElements),
		hasChat: Boolean(statementSettings.hasChat),
		hasChildren: Boolean(statementSettings.hasChildren),
		joiningEnabled: Boolean(statementSettings.joiningEnabled),
		enableAddNewSubQuestionsButton: Boolean(statementSettings.enableAddNewSubQuestionsButton),
		// On unless explicitly turned off; Boolean() would read "never set" as off.
		enableAIImprovement: isPhrasingHelpEnabled(statementSettings),
		isSubmitMode: Boolean(statementSettings.isSubmitMode),
	};
};

const getSetStatementData = (statement: Statement) => {
	const { resultsBy, numberOfResults } = statement.resultsSettings ?? resultsSettingsDefault;
	const { enableAddEvaluationOption, enableAddVotingOption, evaluationType, showEvaluation } =
		getStatementSettings(statement);

	return {
		hasChildren: Boolean(statement.hasChildren),
		resultsBy,
		numberOfResults,
		enableAddEvaluationOption,
		enableAddVotingOption,
		evaluationType,
		showEvaluation,
		membership: statement.membership,
	};
};

interface ToggleSubScreenParams {
	subScreens: Screen[];
	screenLink: Screen;
	statement: Statement;
}

export const toggleSubScreen = ({ statement }: ToggleSubScreenParams): Statement => {
	return {
		...statement,
	};
};

interface CreateStatementFromModalParams {
	title: string;
	creator: Creator;
	paragraphs?: Paragraph[];
	isOptionSelected: boolean;
	parentStatement: Statement | 'top';
	isSendToStoreTemp?: boolean;
	statementType?: StatementType;
}

export async function createStatementFromModal({
	title,
	creator,
	paragraphs,
	parentStatement,
	statementType,
}: CreateStatementFromModalParams) {
	try {
		if (!title) throw new Error('title is undefined');
		if (!parentStatement) throw new Error('Parent statement is missing');

		const newStatement = createStatement({
			...defaultStatementSettings,
			hasChildren: true,
			text: title,
			paragraphs,
			parentStatement,
			statementType: statementType || StatementType.group,
		});

		if (!newStatement) throw new Error('newStatement was not created');

		const saved = await setStatementToDB({
			statement: newStatement,
			parentStatement: parentStatement === 'top' ? 'top' : parentStatement,
		});

		// Dispatch to Redux immediately so the UI updates without waiting for Firestore listener
		store.dispatch(setStatement(newStatement));

		// An answer made here needs the author's own subscription (replies ride on it)
		// and raises the notification-choices prompt, like the other add paths.
		if (saved && statementType === StatementType.option) {
			if (creator?.uid) await subscribeAuthorToAnswer(newStatement, creator);
			announceAnswerPublished(store.dispatch, newStatement.statementId, parentStatement);
		}
	} catch (error) {
		logError(error, { operation: 'settings.statementSettingsCont.unknown' });
	}
}
