import { deleteField, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { number, parse } from 'valibot';
import {
	EvaluationSchema,
	Statement,
	User,
	EvaluationUI,
	evaluationType,
	isTheme,
} from '@freedi/shared-types';
import { setStatementSettingToDB } from '@/controllers/db/statementSettings/setStatementSettings';
import { analyticsService } from '@/services/analytics';
import { logger } from '@/services/logger';
import { store } from '@/redux/store';
import { trackDiscussionAction } from '@/redux/pwa/pwaSlice';
import {
	createEvaluationRef,
	createStatementRef,
	getCurrentTimestamp,
} from '@/utils/firebaseUtils';
import { auth, functions } from '../config';
import { logError } from '@/utils/errorHandling';
import { isVotingQuestion } from '@/helpers/ballot';
import { logEvaluation } from '@/controllers/db/researchLogs/researchLogger';

export async function setEvaluationToDB(
	statement: Statement,
	creator: User,
	evaluation: number,
	demographicAnchorId?: string,
): Promise<void> {
	// Themes are navigation containers; their numbers are roll-ups of their
	// members. Nothing is written, whichever control called us.
	if (isTheme(statement)) {
		logger.info('Evaluation skipped: statement is a theme', {
			statementId: statement.statementId,
		});

		return;
	}

	try {
		parse(number(), evaluation);

		if (evaluation < -1 || evaluation > 1) throw new Error('Evaluation is not in range');

		// Five of the seven call sites take `creator` from Redux, which can lag the
		// live token during an auth transition (anonymous -> Google link, or a
		// session restored after the app has already minted an anonymous user).
		// The security rules pin evaluatorId to request.auth.uid, so a stale
		// creator here does not write the wrong person's vote — it is rejected.
		// Fail here instead, where the reason is legible.
		const signedInUid = auth.currentUser?.uid;
		if (!signedInUid) throw new Error('Cannot evaluate without a Firebase Auth session');
		if (signedInUid !== creator.uid) {
			throw new Error(
				`Evaluator identity is stale: creator ${creator.uid} but session ${signedInUid}`,
			);
		}

		//ids
		const parentId = statement.parentId;
		if (!parentId) throw new Error('ParentId is undefined');

		const statementId = statement.statementId;

		const evaluationId = `${creator.uid}--${statementId}`;

		//set evaluation to db

		const evaluationRef = createEvaluationRef(evaluationId);
		const evaluationData = {
			parentId,
			evaluationId,
			statementId,
			evaluatorId: creator.uid,
			updatedAt: getCurrentTimestamp(),
			evaluation,
			evaluator: creator,
			...(demographicAnchorId ? { demographicAnchorId } : {}),
		};

		parse(EvaluationSchema, evaluationData);

		// Capture previous evaluation from Redux before the write
		const previousEval = store
			.getState()
			.evaluations.userEvaluations.find(
				(e) => e.statementId === statementId && e.evaluatorId === creator.uid,
			)?.evaluation;

		await setDoc(evaluationRef, evaluationData);

		// Research logging
		logEvaluation(
			statementId,
			String(evaluation),
			previousEval !== undefined ? String(previousEval) : undefined,
			statement.topParentId,
		).catch(() => {
			/* handled inside logResearchAction */
		});

		// Track evaluation/vote
		logger.info('Evaluation set', {
			statementId,
			evaluation,
			userId: creator.uid,
		});

		analyticsService.trackStatementVote(
			statementId,
			evaluation, // -1 to 1 scale
			'button', // Could be passed as parameter if needed
		);

		// Track discussion action for notification prompt timing
		const discussionId = statement.topParentId ?? statement.parentId;
		if (discussionId && discussionId !== 'top') {
			store.dispatch(trackDiscussionAction(discussionId));
		}
	} catch (error) {
		logger.error('Failed to set evaluation', error, {
			statementId: statement.statementId,
			userId: creator.uid,
		});
	}
}

export function setEvaluationUIType(statementId: string, evaluationUI: EvaluationUI) {
	const evaluationUIRef = createStatementRef(statementId);
	// Dot-path update — a nested object here would REPLACE the whole
	// evaluationSettings map and wipe anchored/maxVotesPerUser/etc.
	updateDoc(evaluationUIRef, { 'evaluationSettings.evaluationUI': evaluationUI }).catch((error) => {
		logger.error('Error updating evaluation UI', error, { statementId });
	});

	return evaluationUIRef;
}

/**
 * Single source of truth for changing the participation mode
 * (evaluationSettings.evaluationUI). Also derives the rating scale
 * (statementSettings.evaluationType) and enhancedEvaluation so all apps
 * stay consistent.
 */
export function setParticipationMode(statement: Statement, mode: EvaluationUI): void {
	setEvaluationUIType(statement.statementId, mode);

	if (mode === EvaluationUI.voting && !isVotingQuestion(statement)) {
		setStatementSettingToDB({
			statement,
			property: 'votingStartedAt',
			newValue: getCurrentTimestamp(),
			settingsSection: 'questionSettings',
		});
	}

	let evalType: evaluationType;
	switch (mode) {
		case EvaluationUI.voting:
		case EvaluationUI.checkbox:
			evalType = evaluationType.singleLike;
			break;
		case EvaluationUI.suggestions:
		case EvaluationUI.clustering:
		default:
			evalType = evaluationType.range;
			break;
	}

	setStatementSettingToDB({
		statement,
		property: 'evaluationType',
		newValue: evalType,
		settingsSection: 'statementSettings',
	});

	setStatementSettingToDB({
		statement,
		property: 'enhancedEvaluation',
		newValue: evalType === evaluationType.range,
		settingsSection: 'statementSettings',
	});
}

/**
 * Single source of truth for changing the rating scale
 * (statementSettings.evaluationType). Only meaningful when the
 * participation mode is "suggestions" — other modes derive the scale.
 */
export function setRatingScale(statement: Statement, scale: evaluationType): void {
	setStatementSettingToDB({
		statement,
		property: 'evaluationType',
		newValue: scale,
		settingsSection: 'statementSettings',
	});

	setStatementSettingToDB({
		statement,
		property: 'enhancedEvaluation',
		newValue: scale === evaluationType.range,
		settingsSection: 'statementSettings',
	});
}

const EVALUATION_UI_PATH = 'evaluationSettings.evaluationUI';

/**
 * Dotted-path writes into evaluationSettings create the map when the statement
 * has none, and StatementEvaluationSettingsSchema requires evaluationUI - so a
 * map created without it fails every strict parse. Returns the field to merge
 * into the update when (and only when) the stored map lacks evaluationUI;
 * 'suggestions' is what every reader assumes when it is absent. An existing
 * value is never overwritten.
 */
export async function missingEvaluationUIPatch(
	statementId: string,
): Promise<Record<string, EvaluationUI>> {
	const snapshot = await getDoc(createStatementRef(statementId));
	const stored = snapshot.data()?.evaluationSettings?.evaluationUI;

	return stored ? {} : { [EVALUATION_UI_PATH]: EvaluationUI.suggestions };
}

export async function setAnchoredEvaluationSettings(
	statementId: string,
	anchoredSettings: {
		anchored: boolean;
		numberOfAnchoredStatements: number;
		differentiateBetweenAnchoredAndNot?: boolean;
		anchorIcon?: string;
		anchorDescription?: string;
		anchorLabel?: string;
	},
): Promise<void> {
	try {
		const statementRef = createStatementRef(statementId);

		await updateDoc(statementRef, {
			'evaluationSettings.anchored': anchoredSettings,
			...(await missingEvaluationUIPatch(statementId)),
		});

		// Log event
		logger.info('Anchored Sampling Settings Changed', {
			statementId,
			enabled: anchoredSettings.anchored,
			numberOfAnchored: anchoredSettings.numberOfAnchoredStatements,
		});
	} catch (error) {
		logger.error('Error updating anchored evaluation settings', error, {
			statementId,
			anchoredSettings,
		});
		throw error;
	}
}

export async function setMaxVotesPerUser(
	statementId: string,
	maxVotes: number | undefined,
): Promise<void> {
	try {
		const statementRef = createStatementRef(statementId);

		await updateDoc(statementRef, {
			'evaluationSettings.maxVotesPerUser': maxVotes || null,
			...(await missingEvaluationUIPatch(statementId)),
		});

		// Log event
		logger.info('Max Votes Per User Setting Changed', {
			statementId,
			maxVotes: maxVotes || 'unlimited',
		});
	} catch (error) {
		logger.error('Error updating max votes per user', error, {
			statementId,
			maxVotes,
		});
		throw error;
	}
}

export async function setConfidenceIndexSettings(
	statementId: string,
	settings: {
		targetPopulation?: number;
		samplingQuality?: number;
	},
): Promise<void> {
	try {
		const statementRef = createStatementRef(statementId);

		const updateData: Record<string, number | string | ReturnType<typeof deleteField>> = {
			...(await missingEvaluationUIPatch(statementId)),
		};
		if (settings.targetPopulation !== undefined) {
			// Clearing REMOVES the field rather than writing null. A null fails
			// the `optional(number())` schema on the way back in, and — more
			// importantly — an explicit null on a question would shadow the
			// stakeholder count declared on the group above it, silently
			// disabling inheritance for everything beneath.
			updateData['evaluationSettings.targetPopulation'] =
				settings.targetPopulation > 0 ? settings.targetPopulation : deleteField();
		}
		if (settings.samplingQuality !== undefined) {
			updateData['evaluationSettings.samplingQuality'] = settings.samplingQuality;
		}

		await updateDoc(statementRef, updateData);

		logger.info('Confidence Index Settings Changed', {
			statementId,
			...settings,
		});
	} catch (error) {
		logger.error('Error updating confidence index settings', error, {
			statementId,
			settings,
		});
		throw error;
	}
}

interface RecalculateIndicesResult {
	success: boolean;
	optionsUpdated: number;
	targetPopulation: number | undefined;
	samplingQuality: number;
}

export async function requestRecalculateIndices(
	statementId: string,
): Promise<RecalculateIndicesResult> {
	try {
		const recalculate = httpsCallable<{ statementId: string }, RecalculateIndicesResult>(
			functions,
			'recalculateIndices',
		);

		const result = await recalculate({ statementId });

		logger.info('Indices recalculated', {
			statementId,
			optionsUpdated: result.data.optionsUpdated,
		});

		return result.data;
	} catch (error) {
		logError(error, {
			operation: 'setEvaluation.requestRecalculateIndices',
			statementId,
		});
		throw error;
	}
}
