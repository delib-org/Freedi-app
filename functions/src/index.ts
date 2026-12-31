// First: the defaults must be set before any function below is defined.
import './globalOptions';
import {
	onDocumentUpdated,
	onDocumentCreated,
	onDocumentWritten,
	onDocumentDeleted,
} from 'firebase-functions/v2/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { Request, Response } from 'firebase-functions/v1';
// The Firebase Admin SDK
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

// Import collection constants
import { Collections, StatementType, functionConfig, Statement } from '@freedi/shared-types';

// Structured error handling
import { logError } from './utils/errorHandling';
import { moderateEditedAnswer, moderateNewAnswer } from './moderation/fn_moderateNewAnswer';
import {
	createFirestoreFunction,
	getTimestamp,
	HOT_TRIGGER_MEMORY,
} from './utils/createFirestoreFunction';

export { getTimestamp };
import { initFunctionsSentry } from './utils/sentry';

// Before anything else, so a crash during cold start is reported too.
// No-op without a DSN, so the emulator and tests are unaffected.
initFunctionsSentry();

// HTTP auth/authorization helpers (extracted for unit testing)
import {
	verifyAuthToken,
	requireSystemAdmin,
	withVerifiedUser,
	type AuthedHttpHandler,
} from './utils/httpAuth';
import { RATE_BUDGETS, type RateBudget } from './config/rateBudgets';
import { TRIGGER_MAX_INSTANCES } from './config/triggerLimits';
import { legacyStatementTriggers } from './statementDispatch/legacyTriggers';
import { onAccessScopeJobWritten } from './accessScope/fn_accessScopeJob';
import { isAccessScopeOnlyWrite } from './accessScope/scopeOnlyWrite';
import { restampOnAccessChange, stampNewStatement } from './accessScope/stampAccessScope';
import { skipWhenDispatcherOwns } from './statementDispatch/cutover';

// Import function modules
import { onChatStatementCreated } from './chat/fn_onChatStatementCreated';
import { onChatEvaluationCreated } from './chat/fn_onChatEvaluationCreated';
import { onResearchModeJob } from './researchMode/fn_onResearchModeJob';
import { ssrChat } from './chat/ssrChat';
import { rescoreStatement } from './chat/fn_rescoreStatement';
import { redeemInvite, updateMembership } from './chat/fn_invite';
import {
	generateDialecticalRevision,
	acceptDialecticalRevision,
} from './chat/fn_dialecticalRevision';
import {
	deleteEvaluation,
	newEvaluation,
	updateEvaluation,
	updateChosenOptions,
} from './evaluation';
import { updateResultsSettings } from './fn_results';
import {
	getQuestionOptions,
	// updateNumberOfNewSubStatements,
} from './fn_statements';
import { updateVote } from './fn_vote';
import { onNewSubscription, onStatementDeletionDeleteSubscriptions } from './fn_subscriptions';
import {
	onSubscriptionCreated,
	onSubscriptionDeleted,
	onSubscriptionUpdated,
} from './fn_subscriptionLifecycle';
import { updateParentOnChildUpdate, updateParentOnChildDelete } from './fn_statement_updates';
import {
	getRandomStatements,
	getTopStatements,
	getUserOptions,
	maintainRole,
	maintainDeliberativeElement,
	maintainStatement,
	maintainSubscriptionToken,
	updateAverageEvaluation,
	recalculateEvaluations,
	addRandomSeed,
	backfillEvaluationType,
	backfillParentsArray,
	backfillSubscriptionFields,
} from './fn_httpRequests';
import { findSimilarStatements } from './fn_findSimilarStatements';
import { detectMultipleSuggestions } from './fn_detectMultipleSuggestions';
import { mergeStatements } from './fn_mergeStatements';
import { prepareSuggestion } from './fn_prepareSuggestion';
import { updateApprovalResults } from './fn_approval';
import { setImportanceToStatement } from './fn_importance';
import { updateAgrees } from './fn_agree';
import { updateStatementWithViews } from './fn_views';
import {
	getInitialMCData,
	addMassConsensusMember,
	removeOptionFromMassConsensus,
	updateOptionInMassConsensus,
	addMemberToMassConsensus,
} from './fn_massConsensus';
import { addFeedback } from './fn_feedback';
import {
	addEmailSubscriber,
	sendEmailToSubscribers,
	getEmailSubscriberCount,
	unsubscribeEmail,
} from './fn_emailNotifications';
import { getCluster, recoverLastSnapshot } from './fn_clusters';
import { getBulkStatements, writeStatementDeletionTombstone } from './fn_bulkStatements';
import { checkProfanity } from './fn_profanityChecker';
import { recalculateStatementEvaluations } from './fn_recalculateEvaluations';
import { fullExport } from './fn_fullExport';
import { deleteResearchLogs } from './fn_deleteResearchLogs';
import { countAppOpen } from './platformActivity/fn_countAppOpen';
import { getPlatformActivity } from './platformActivity/fn_getPlatformActivity';
import { cleanupResearchLogs } from './fn_researchRetention';
import { scheduledStatementHistorySnapshot } from './statements/history/scheduledSnapshot';
import { cleanupStatementHistory } from './statements/history/historyRetention';
import { recalculateIndices } from './fn_recalculateIndices';
import { fixClusterIntegration } from './fn_fixClusterIntegration';
import { setMapFilter } from './fn_setMapFilter';
import { handleImproveSuggestion } from './fn_improveSuggestion';
import { onStatementCreated } from './fn_statementCreation';
import { analyzeSubscriptionPatterns } from './fn_metrics';

// Polarization Index Migration
import {
	recalculatePolarizationIndexForStatement,
	recalculatePolarizationIndexForParent,
	recalculatePolarizationIndexForGroup,
} from './migrations/recalculatePolarizationIndex';

// Token Cleanup Scheduled Function
import { cleanupStaleTokens, performTokenCleanup } from './fn_tokenCleanup';

// Admin Stats (KPI aggregation)
import { performUserStatsRefresh, backfillAdminStats } from './fn_adminStats';
import { drainAdminStatShards } from './adminStats/adminStatShards';
import { syncQuestionCounterCopies } from './progress/syncQuestionCounterCopies';

// Engagement System (Phase 1-3: Credits, Levels, Badges, Streaks, Notification Queue, Digests)
import {
	calculateStreaks,
	performStreakCalculation,
} from './engagement/scheduled/streakCalculator';
import { seedDefaultCreditRules } from './engagement/credits/creditRules';
import { trackDailyLogin } from './engagement/credits/trackEngagement';
import {
	processQueueItem,
	processPendingQueueItems,
} from './engagement/notifications/queueProcessor';
import { sendDailyDigests, processDailyDigests } from './engagement/scheduled/dailyDigest';
import { sendWeeklyDigests, processWeeklyDigests } from './engagement/scheduled/weeklyDigest';
import { sendResearchDigests } from './researchMode/fn_sendResearchDigests';
import { sendLargeQuestionDigests } from './engagement/scheduled/largeQuestionDigestRun';
import type { NotificationQueueItem } from '@freedi/shared-types';

import { triggerTopicClusterPipeline } from './fn_topicClustering';

// Strategic export (AI-ready report)
import { strategicExport } from './fn_strategicExport';

// Privacy-preserving user-data export (k-anonymized, server-side aggregation)
import { privacyExport } from './fn_privacyExport';

// Popper-Hebbian functions
import { analyzeFalsifiability } from './fn_popperHebbian_analyzeFalsifiability';
import { refineIdea } from './fn_popperHebbian_refineIdea';
import { onEvidencePostCreate, onEvidencePostUpdate } from './fn_popperHebbian_onEvidencePost';
import { summarizeLink } from './fn_popperHebbian_summarizeLink';
import { improveProposalWithAI } from './fn_popperHebbian_improveProposal';

// Room Assignment functions
import {
	createRoomAssignments,
	notifyRoomParticipants,
	getRoomAssignments,
	getMyRoomAssignment,
	deleteRoomAssignments,
} from './fn_roomAssignment';

// Split Joined Option functions
import {
	splitJoinedOption,
	getOptionsExceedingMax,
	getAllOptionsWithMembers,
	clearAllRoomsForParent,
	cleanupDuplicateRoomSettings,
} from './fn_splitJoinedOption';

// Statement Type Detection
import { detectStatementType } from './fn_detectStatementType';

// Discussion Summarization
import { summarizeDiscussion } from './fn_summarizeDiscussion';

// Integration of Similar Statements
import {
	findSimilarForIntegration,
	executeIntegration,
	reverseIntegrationCallable,
} from './fn_integrateSimilarStatements';

// Top Answers admin panel — on-demand recompute of statement.results / isChosen
import { recomputeTopOptions } from './fn_recomputeTopOptions';
import { reconcileEvaluatorCount } from './fn_reconcileEvaluatorCount';
import { searchStatements } from './fn_searchStatements';
import { getAnswerBatch } from './fn_getAnswerBatch';
import { searchQuestionsByMeaning } from './fn_searchQuestionsByMeaning';

// Bulk Idea Synthesis (admin-triggered near-duplicate detection)
import {
	synthesizeIdeasPreview,
	synthesizeIdeasExecute,
	regenerateSynthesisProposal,
} from './fn_synthesizeIdeas';

// Google Docs Import
import { importGoogleDoc } from './fn_importGoogleDocs';

// Document Version AI Processing
import { processVersionAI } from './fn_versionAI';

// Sign Document Report AI narrative
import { generateDocumentReportAI } from './fn_documentReport';

// Suggestion Refinement AI (per-suggestion synthesis + improvement)
import { processRefinementAI } from './fn_refinementAI';

// Auto-Generate Version on Suggestion Threshold
import { onSuggestionCreatedAutoGenerate } from './fn_autoGenerateVersion';

// Paragraph Version Control (MVP)
import { fn_notifyAdminReplacementPending } from './fn_notifyAdminReplacementPending';

// Civil Activity Hub — Join Form exports
import { fn_removeUserFromSheet } from './engagement/joinForm/fn_removeUserFromSheet';
import { fn_backupJoinFormSubmission } from './engagement/joinForm/fn_backupJoinRegistration';
import { fn_reconcileJoinSheet } from './engagement/joinForm/fn_reconcileJoinSheet';
import { fn_syncSubmissionToSheet } from './engagement/joinForm/fn_syncSubmissionToSheet';
import { fn_joinOption } from './engagement/joinForm/fn_joinOption';
import { getSheetServiceAccountEmail } from './engagement/joinForm/fn_getSheetServiceAccountEmail';
import { testSheetAccess } from './engagement/joinForm/fn_testSheetAccess';
import { createOrganizerSuggestion } from './engagement/joinForm/fn_createOrganizerSuggestion';
import { resolveJoinIntents } from './engagement/joinForm/fn_resolveJoinIntents';

// Civil Activity Hub — Join Delegate (per-question solution-editing delegation)
import { fn_createJoinDelegateInvite } from './engagement/joinDelegate/fn_createJoinDelegateInvite';
import { fn_acceptJoinDelegateInvite } from './engagement/joinDelegate/fn_acceptJoinDelegateInvite';
import { fn_revokeJoinDelegate } from './engagement/joinDelegate/fn_revokeJoinDelegate';
import { fn_joinDeleteStatementTree } from './engagement/joinDelete/fn_joinDeleteStatementTree';
import { fn_onJoinDelegateInvitationCreated } from './engagement/joinDelegate/fn_onJoinDelegateInvitationCreated';
import { fn_onCommentVerdictWritten } from './engagement/helperPoints/fn_onCommentVerdictWritten';

// ── Organizations (WizCol Studio) ──
import { fn_createOrganization } from './organizations/fn_createOrganization';
import { fn_inviteOrgMember } from './organizations/fn_inviteOrgMember';
import { fn_acceptOrgInvite } from './organizations/fn_acceptOrgInvite';
import { fn_removeOrgMember } from './organizations/fn_removeOrgMember';
import { fn_revokeOrgInvite } from './organizations/fn_revokeOrgInvite';
import { fn_resendOrgInvite } from './organizations/fn_resendOrgInvite';
import { fn_createOrgStatement } from './organizations/fn_createOrgStatement';
import { fn_linkOrgStatement } from './organizations/fn_linkOrgStatement';
import { fn_renameOrgActivity } from './organizations/fn_renameOrgActivity';
import { fn_unlinkOrgStatement } from './organizations/fn_unlinkOrgStatement';
import { fn_studioSurveyStats } from './organizations/fn_studioSurveyStats';
import { fn_studioSignStats } from './organizations/fn_studioSignStats';

// ── WizCol Studio: Process (תהליך), stages and the activities they reference ──
import {
	fn_studioProcessCreate,
	fn_studioProcessUpdate,
	fn_studioProcessStageSave,
	fn_studioProcessStageRemove,
	fn_studioProcessResolveRef,
	fn_studioProcessLinkActivity,
	fn_studioProcessUnlinkActivity,
	fn_studioActivityExport,
} from './organizations/process';

// ── "Start a question with AI" (WizCol Studio): planner, build, scheduled actions ──
import {
	fn_studioPlanStart,
	fn_studioPlanMessage,
	fn_studioPlanBuild,
	fn_studioPlanRate,
	fn_studioScheduledActionUpsert,
	fn_studioScheduledActionCancel,
	fn_studioDraftFromResults,
	fn_studioSetDocumentStatus,
	fn_studioSeedOptions,
	studioScheduledActionSweep,
	studioPlanOutcomeSnapshot,
} from './organizations/studio';

// ── Question progress, Home surfacing & nudges (WizCol Studio) ──
import { ensureTopParentSubscription } from './fn_ensureTopParentSubscription';
import { fn_nudgeQuestionSubscribers } from './fn_nudgeQuestionSubscribers';
import { fn_recomputeQuestionProgress } from './progress/fn_recomputeQuestionProgress';

// Dynamic OG Tags for social media sharing
import { serveOgTags } from './fn_dynamicOgTags';
import { serveJoinShareRoutes } from './fn_joinShareRoutes';
import {
	generateBulkEmbeddings,
	getEmbeddingStatus,
	regenerateEmbedding,
	deleteEmbedding,
} from './fn_embeddingOperations';

// Condensation / Grouped Suggestions
import {
	runCondensation,
	onEvaluationChangeRecomputeCondensationClusters,
} from './condensation/fn_runCondensation';
import { suggestClusterTitle } from './condensation/fn_suggestClusterTitle';
import { mergeClusters } from './condensation/fn_mergeClusters';

// Scheduled drift correction for evaluation aggregates
import { evaluationDriftCorrection } from './fn_evaluationDriftCorrection';

// Initialize Firebase only if not already initialized
if (!getApps().length) {
	initializeApp();
}
export const db = getFirestore();

// Environment configuration
// NODE_ENV is set by GCP at runtime; ENVIRONMENT comes from functions/.env (env-loader)
const isProduction =
	process.env.NODE_ENV === 'production' || process.env.ENVIRONMENT === 'production';

/**
 * Gets current timestamp in HH:MM:SS.mmm format
 */

console.info(`[${getTimestamp()}] Environment:`, isProduction ? 'Production' : 'Development');

/**
 * CORS configuration based on environment
 */
const corsConfig = isProduction
	? [
			'https://freedi.tech',
			'https://delib.web.app',
			'https://freedi-test.web.app',
			'https://delib-5.web.app',
			'https://wizcol-app.web.app',
			'https://wizcol-app.firebaseapp.com',
			'https://app.wizcol.com',
			'https://sign.wizcol.com',
			// Join calls improveSuggestion from the browser
			'https://join.wizcol.com',
			'https://wizcol-join.web.app',
			'https://wizcol-join.firebaseapp.com',
		]
	: [
			'http://localhost:5173',
			'http://localhost:5174',
			'http://localhost:5175',
			'http://localhost:5176',
			'http://localhost:5177',
			'http://localhost:5178',
			'http://localhost:5179',
			'http://localhost:5189',
			'http://127.0.0.1:5189',
		];

/**
 * Creates a wrapper for HTTP functions with standardized error handling
 * @param {Function} handler - The function handler to wrap
 * @returns {Function} - Wrapped function with error handling
 */
const wrapHttpFunction = (handler: (req: Request, res: Response) => Promise<void>) => {
	return onRequest(
		{
			...functionConfig,
			cors: corsConfig,
		},
		async (req, res) => {
			const startTime = Date.now();
			const startTimestamp = getTimestamp();
			const functionName = handler.name || 'HTTP function';
			console.info(`[${startTimestamp}] ▶ Starting ${functionName}`);

			try {
				await handler(req, res);
				const duration = Date.now() - startTime;
				const endTimestamp = getTimestamp();
				console.info(`[${endTimestamp}] ✓ Completed ${functionName} in ${duration}ms`);
			} catch (error) {
				const duration = Date.now() - startTime;
				const endTimestamp = getTimestamp();
				logError(error, {
					operation: `httpFunction.${functionName}`,
					metadata: { duration, endTimestamp },
				});
				res.status(500).json({ ok: false, error: 'Internal Server Error' });
			}
		},
	);
};

/**
 * Creates a wrapper for memory-intensive HTTP functions (AI, embeddings, etc.)
 * Uses 1GB memory instead of the default (globalOptions.ts)
 * @param {Function} handler - The function handler to wrap
 * @returns {Function} - Wrapped function with error handling and increased memory
 */
const wrapMemoryIntensiveHttpFunction = (
	handler: (req: Request, res: Response) => Promise<void>,
) => {
	return onRequest(
		{
			...functionConfig,
			cors: corsConfig,
			memory: '1GiB',
		},
		async (req, res) => {
			const startTime = Date.now();
			const startTimestamp = getTimestamp();
			const functionName = handler.name || 'HTTP function';
			console.info(`[${startTimestamp}] ▶ Starting ${functionName} (memory-intensive)`);

			try {
				await handler(req, res);
				const duration = Date.now() - startTime;
				const endTimestamp = getTimestamp();
				console.info(`[${endTimestamp}] ✓ Completed ${functionName} in ${duration}ms`);
			} catch (error) {
				const duration = Date.now() - startTime;
				const endTimestamp = getTimestamp();
				logError(error, {
					operation: `memoryIntensiveHttpFunction.${functionName}`,
					metadata: { duration, endTimestamp },
				});
				res.status(500).json({ ok: false, error: 'Internal Server Error' });
			}
		},
	);
};

/**
 * Creates a wrapper for admin/maintenance HTTP functions.
 * Requires a valid Firebase ID token in the Authorization header AND that the
 * authenticated user is a system admin (usersV2/{uid}.systemAdmin === true).
 * Authentication alone is NOT sufficient — these endpoints run database-wide
 * maintenance/migration jobs and must never be reachable by ordinary
 * (including anonymous) users.
 * @param {Function} handler - The function handler to wrap
 * @returns {Function} - Wrapped function with auth, authorization and error handling
 */
const wrapAdminHttpFunction = (
	handler: (req: Request, res: Response) => Promise<void>,
	overrides: {
		memory?: '512MiB' | '1GiB' | '2GiB' | '4GiB' | '8GiB';
		timeoutSeconds?: number;
		secrets?: string[];
	} = {},
) => {
	return onRequest(
		{
			...functionConfig,
			cors: corsConfig,
			...overrides,
		},
		async (req, res) => {
			// Authentication is not enough — require system-admin authorization.
			const uid = await requireSystemAdmin(req, res);
			if (!uid) return;

			const startTime = Date.now();
			const startTimestamp = getTimestamp();
			const functionName = handler.name || 'Admin HTTP function';
			console.info(`[${startTimestamp}] ▶ Starting ${functionName} (admin, uid: ${uid})`);

			try {
				await handler(req, res);
				const duration = Date.now() - startTime;
				const endTimestamp = getTimestamp();
				console.info(`[${endTimestamp}] ✓ Completed ${functionName} in ${duration}ms`);
			} catch (error) {
				const duration = Date.now() - startTime;
				const endTimestamp = getTimestamp();
				logError(error, {
					operation: `adminHttpFunction.${functionName}`,
					metadata: { duration, endTimestamp, uid },
				});
				res.status(500).json({ ok: false, error: 'Internal Server Error' });
			}
		},
	);
};

/**
 * HTTP function that requires a valid Firebase ID token and hands the verified
 * uid to the handler. Anonymous users pass, so zero-signup flows keep working.
 */
const wrapAuthedHttpFunction = (handler: AuthedHttpHandler, budget?: RateBudget) =>
	wrapHttpFunction(withVerifiedUser(handler, budget));

/** Same gate for AI and embedding endpoints, with the 1GB memory tier. */
const wrapAuthedMemoryIntensiveHttpFunction = (handler: AuthedHttpHandler, budget?: RateBudget) =>
	wrapMemoryIntensiveHttpFunction(withVerifiedUser(handler, budget));

// --------------------------
// HTTP FUNCTIONS
// --------------------------
exports.getRandomStatements = wrapAuthedHttpFunction(getRandomStatements);
exports.getTopStatements = wrapAuthedHttpFunction(getTopStatements);
exports.getUserOptions = wrapAuthedHttpFunction(getUserOptions);
exports.findSimilarStatements = wrapAuthedMemoryIntensiveHttpFunction(
	findSimilarStatements,
	RATE_BUDGETS.findSimilarStatements,
);
exports.massConsensusGetInitialData = wrapAuthedHttpFunction(getInitialMCData);
exports.getQuestionOptions = wrapAuthedHttpFunction(getQuestionOptions);
exports.massConsensusAddMember = wrapAuthedHttpFunction(addMassConsensusMember);
exports.addFeedback = wrapAuthedHttpFunction(addFeedback, RATE_BUDGETS.addFeedback);

// Email notification functions
exports.addEmailSubscriber = wrapAuthedHttpFunction(
	addEmailSubscriber,
	RATE_BUDGETS.addEmailSubscriber,
);
exports.sendEmailToSubscribers = wrapAuthedHttpFunction(sendEmailToSubscribers);
exports.getEmailSubscriberCount = wrapAuthedHttpFunction(getEmailSubscriberCount);
// Stays public: reachable from an emailed link with no login. See fn_emailNotifications.ts.
exports.unsubscribeEmail = wrapHttpFunction(unsubscribeEmail);
exports.getCluster = wrapAuthedHttpFunction(getCluster);
exports.recoverLastSnapshot = wrapAuthedHttpFunction(recoverLastSnapshot);
// Bulk fetch for "Load all" (mind-map / agreement-map / collaboration-index).
// Authenticated via Firebase ID token inside the handler (verifyAuthToken).
exports.getBulkStatements = wrapHttpFunction(getBulkStatements);
exports.checkProfanity = checkProfanity;
exports.recalculateStatementEvaluations = recalculateStatementEvaluations;
exports.fullExport = fullExport;
exports.deleteResearchLogs = deleteResearchLogs;

// Which apps and groups were active lately (admin console, system admins only)
exports.getPlatformActivity = getPlatformActivity;
// Timer and QR say they were opened (public: they have no accounts)
exports.countAppOpen = countAppOpen;
exports.cleanupResearchLogs = cleanupResearchLogs;
exports.scheduledStatementHistorySnapshot = scheduledStatementHistorySnapshot;
exports.cleanupStatementHistory = cleanupStatementHistory;
exports.recalculateIndices = recalculateIndices;
exports.fixClusterIntegration = fixClusterIntegration;
exports.setMapFilter = setMapFilter;
exports.improveSuggestion = wrapAuthedMemoryIntensiveHttpFunction(
	handleImproveSuggestion,
	RATE_BUDGETS.improveSuggestion,
);
exports.detectMultipleSuggestions = wrapAuthedMemoryIntensiveHttpFunction(
	detectMultipleSuggestions,
	RATE_BUDGETS.detectMultipleSuggestions,
);
exports.mergeStatements = wrapAuthedMemoryIntensiveHttpFunction(
	mergeStatements,
	RATE_BUDGETS.mergeStatements,
);
// One round trip for the MC "Add your idea" flow: moderation + split + similar
exports.prepareSuggestion = wrapAuthedMemoryIntensiveHttpFunction(
	prepareSuggestion,
	RATE_BUDGETS.prepareSuggestion,
);
exports.detectStatementType = wrapAuthedMemoryIntensiveHttpFunction(
	detectStatementType,
	RATE_BUDGETS.detectStatementType,
);

// PHASE 4 FIX: Metrics and monitoring functions
exports.analyzeSubscriptionPatterns = wrapAdminHttpFunction(analyzeSubscriptionPatterns);

// Maintenance HTTP functions (admin auth required)
exports.maintainRole = wrapAdminHttpFunction(maintainRole);
exports.maintainDeliberativeElement = wrapAdminHttpFunction(maintainDeliberativeElement);
exports.maintainStatement = wrapAdminHttpFunction(maintainStatement);
exports.maintainSubscriptionToken = wrapAdminHttpFunction(maintainSubscriptionToken);
exports.updateAverageEvaluation = wrapAdminHttpFunction(updateAverageEvaluation);
exports.recalculateEvaluations = wrapAdminHttpFunction(recalculateEvaluations);
exports.addRandomSeed = wrapAdminHttpFunction(addRandomSeed);
exports.backfillEvaluationType = wrapAdminHttpFunction(backfillEvaluationType);
exports.backfillParentsArray = wrapAdminHttpFunction(backfillParentsArray);
exports.backfillSubscriptionFields = wrapAdminHttpFunction(backfillSubscriptionFields);

// --------------------------
// FIRESTORE TRIGGER FUNCTIONS
// --------------------------

// Statement functions
// exports.updateNumberOfNewSubStatements = createFirestoreFunction(
// 	`/${Collections.statements}/{statementId}`,
// 	onDocumentCreated,
// 	updateNumberOfNewSubStatements,
// 	'updateNumberOfNewSubStatements'
// );

// ============================================
// CONSOLIDATED STATEMENT CREATION FUNCTION
// ============================================
// This single function replaces multiple individual functions to reduce triggers
exports.onStatementCreated = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentCreated,
	async (event: Parameters<typeof onStatementCreated>[0]) => {
		await Promise.all([
			onStatementCreated(event),
			// Rides here rather than adding a trigger to the hottest collection.
			stampNewStatement(event.data?.data() as Statement | undefined),
		]);
	},
	'onStatementCreated',
	{ memory: HOT_TRIGGER_MEMORY, maxInstances: TRIGGER_MAX_INSTANCES.statementCreate },
);

// Its own trigger because it calls an AI model, which statementDispatch does not allow.
exports.moderateNewAnswer = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentCreated,
	moderateNewAnswer,
	'moderateNewAnswer',
	{ maxInstances: TRIGGER_MAX_INSTANCES.answerModeration },
);

// The same check on an edited answer or a chat message turned into one. Starts on
// every statement update and leaves at once unless the words or the type changed.
exports.moderateEditedAnswer = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentUpdated,
	moderateEditedAnswer,
	'moderateEditedAnswer',
	{ memory: HOT_TRIGGER_MEMORY, maxInstances: TRIGGER_MAX_INSTANCES.statementWrite },
);

// ============================================
// Dialectical Chat app (apps/chat)
// ============================================
exports.onChatStatementCreated = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentCreated,
	onChatStatementCreated,
	'onChatStatementCreated',
	{ maxInstances: TRIGGER_MAX_INSTANCES.statementCreate },
);
// onDocumentWritten (not -Created): re-votes (update) and retractions (delete)
// must recompute the option's denormalized C / average / evaluator count too.
exports.onChatEvaluationCreated = createFirestoreFunction(
	`/${Collections.evaluations}/{evaluationId}`,
	onDocumentWritten,
	onChatEvaluationCreated,
	'onChatEvaluationCreated',
	{ maxInstances: TRIGGER_MAX_INSTANCES.ratingSideEffect },
);
// Sign Research Mode. Starts only on its own job collection, so nothing else runs it.
exports.onResearchModeJob = createFirestoreFunction(
	`/${Collections.researchModeJobs}/{jobId}`,
	onDocumentWritten,
	onResearchModeJob,
	'onResearchModeJob',
	{ memory: HOT_TRIGGER_MEMORY, maxInstances: TRIGGER_MAX_INSTANCES.researchMode },
);
exports.ssrChat = ssrChat;
exports.rescoreStatement = rescoreStatement;
exports.redeemInvite = redeemInvite;
exports.updateMembership = updateMembership;
exports.generateDialecticalRevision = generateDialecticalRevision;
exports.acceptDialecticalRevision = acceptDialecticalRevision;

// ============================================
// DEPRECATED: Individual statement creation functions
// Commented out in favor of consolidated onStatementCreated
// ============================================
// exports.updateInAppNotifications = createFirestoreFunction(
//   `/${Collections.statements}/{statementId}`,
//   onDocumentCreated,
//   updateInAppNotifications,
//   "updateInAppNotifications"
// );

// exports.setAdminsToNewStatement = createFirestoreFunction(
//   `/${Collections.statements}/{statementId}`,
//   onDocumentCreated,
//   setAdminsToNewStatement,
//   "setAdminsToNewStatement"
// );

// exports.updateChosenOptionsOnOptionCreate = createFirestoreFunction(
//   `/${Collections.statements}/{statementId}`,
//   onDocumentCreated,
//   updateChosenOptions,
//   "updateChosenOptionsOnOptionCreate"
// );

// exports.addOptionToMassConsensus = createFirestoreFunction(
//   `/${Collections.statements}/{statementId}`,
//   onDocumentCreated,
//   addOptionToMassConsensus,
//   "addOptionToMassConsensus"
// );

// exports.updateParentOnChildCreate - Now handled in onStatementCreated

// ============================================
// ACTIVE FUNCTIONS
// ============================================
exports.updateStatementWithViews = createFirestoreFunction(
	`/${Collections.statementViews}/{viewId}`,
	onDocumentCreated,
	updateStatementWithViews,
	'updateStatementWithViews',
	{ maxInstances: TRIGGER_MAX_INSTANCES.viewWrite },
);

// ── Question progress, Home surfacing & nudges (WizCol Studio) ──
// Mirror a `member` subscription onto the top parent when a user subscribes
// to a nested statement (so the group shows on Home). Progress counters are
// hooked inside onStatementCreated / newEvaluation / updateStatementWithViews.
exports.ensureTopParentSubscription = createFirestoreFunction(
	`/${Collections.statementsSubscribe}/{subscriptionId}`,
	onDocumentCreated,
	ensureTopParentSubscription,
	'ensureTopParentSubscription',
	{ maxInstances: TRIGGER_MAX_INSTANCES.subscriptionWrite },
);
exports.fn_recomputeQuestionProgress = fn_recomputeQuestionProgress;
exports.fn_nudgeQuestionSubscribers = fn_nudgeQuestionSubscribers;

exports.onStatementDeletion = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentDeleted,
	onStatementDeletionDeleteSubscriptions,
	`onStatementDeletionDeleteSubscriptions`,
);

// Tombstone for delta listeners: clients that bulk-loaded a scope only see
// docs whose lastUpdate changed, so hard deletes must be broadcast separately.
exports.onStatementDeletionTombstone = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentDeleted,
	writeStatementDeletionTombstone,
	'writeStatementDeletionTombstone',
);

// A deleted statement's vectors (statementEmbeddings/{id}) go with it.
exports.onStatementDeletionEmbedding = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentDeleted,
	async (event: {
		params: { statementId: string };
		data?: { data: () => { statementType?: unknown } | undefined };
	}) => {
		const deleted = event.data?.data();
		await Promise.all([
			deleteEmbeddingDoc(event.params.statementId),
			// A deleted question's search-by-meaning vector goes too.
			deleted?.statementType === StatementType.question
				? deleteQuestionEmbedding(event.params.statementId)
				: Promise.resolve(),
		]);
	},
	'onStatementDeletionEmbedding',
);

// Subscription functions
// PHASE 2 FIX: Renamed for clarity - handles waiting role subscriptions and admin notifications
exports.handleWaitingRoleSubscriptions = createFirestoreFunction(
	`/${Collections.statementsSubscribe}/{subscriptionId}`,
	onDocumentWritten,
	onNewSubscription,
	'handleWaitingRoleSubscriptions',
	{ memory: HOT_TRIGGER_MEMORY, maxInstances: TRIGGER_MAX_INSTANCES.subscriptionWrite },
);

// Subscription updates: revert bans of admins/creators, then keep the user's
// userFeed entry in step with role changes (deployed name kept for continuity).
exports.validateRoleChange = createFirestoreFunction(
	`/${Collections.statementsSubscribe}/{subscriptionId}`,
	onDocumentUpdated,
	onSubscriptionUpdated,
	'validateRoleChange',
	{ memory: HOT_TRIGGER_MEMORY, maxInstances: TRIGGER_MAX_INSTANCES.subscriptionWrite },
);

// Membership lifecycle: numberOfMembers + userFeed entry. Split from the old
// onDocumentWritten `updateStatementMemberCount`, which was also invoked by
// every subscription UPDATE (activity stamps, read-state) only to return early.
exports.onSubscriptionCreatedMembership = createFirestoreFunction(
	`/${Collections.statementsSubscribe}/{subscriptionId}`,
	onDocumentCreated,
	onSubscriptionCreated,
	'onSubscriptionCreatedMembership',
	{ maxInstances: TRIGGER_MAX_INSTANCES.subscriptionWrite },
);
exports.onSubscriptionDeletedMembership = createFirestoreFunction(
	`/${Collections.statementsSubscribe}/{subscriptionId}`,
	onDocumentDeleted,
	onSubscriptionDeleted,
	'onSubscriptionDeletedMembership',
	{ maxInstances: TRIGGER_MAX_INSTANCES.subscriptionWrite },
);

// New v2 functions to update statements and subscriptions efficiently
// These are v2 functions, so we export them directly without the wrapper
// Note: updateParentOnChildCreate is now handled in onStatementCreated
// exports.updateParentOnChildCreate = updateParentOnChildCreate;
// One trigger for the statement handlers that exit on a field check. Inert until
// STATEMENT_DISPATCH_CUTOVER_MS is set; see docs/scale/statement-dispatch-cutover.md.
export { onStatementWriteDispatch } from './statementDispatch/onStatementWriteDispatch';
exports.updateParentOnChildUpdate = updateParentOnChildUpdate;
exports.onAccessScopeJobWritten = onAccessScopeJobWritten;
exports.updateParentOnChildDelete = updateParentOnChildDelete;
// REMOVED: updateSubscriptionsSimpleStatement — replaced by Snapshot + Overlay pattern

// DEPRECATED: This function is no longer needed
// exports.updateParentStatementOnChildChange = updateParentStatementOnChildChange;

// Mass Consensus functions (for updates and deletes only)
// Create is now handled in onStatementCreated
exports.removeOptionFromMassConsensus = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentDeleted,
	removeOptionFromMassConsensus,
	'removeOptionFromMassConsensus',
);
exports.updateOptionInMassConsensus = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentUpdated,
	skipWhenDispatcherOwns(updateOptionInMassConsensus),
	'updateOptionInMassConsensus',
);

exports.addMemberToMassConsensus = createFirestoreFunction(
	`/${Collections.massConsensusMembers}/{memberId}`,
	onDocumentCreated,
	addMemberToMassConsensus,
	'addMemberToMassConsensus',
);

// Evaluation functions
exports.onSetChoseBySettings = createFirestoreFunction(
	`/${Collections.choseBy}/{statementId}`,
	onDocumentWritten,
	updateChosenOptions,
	'onSetChoseBySettings',
);

exports.newEvaluation = createFirestoreFunction(
	`/${Collections.evaluations}/{evaluationId}`,
	onDocumentCreated,
	newEvaluation,
	'newEvaluation',
	{ memory: HOT_TRIGGER_MEMORY, maxInstances: TRIGGER_MAX_INSTANCES.ratingWrite },
);

exports.deleteEvaluation = createFirestoreFunction(
	`/${Collections.evaluations}/{evaluationId}`,
	onDocumentDeleted,
	deleteEvaluation,
	'deleteEvaluation',
	{ memory: HOT_TRIGGER_MEMORY, maxInstances: TRIGGER_MAX_INSTANCES.ratingWrite },
);

exports.updateEvaluation = createFirestoreFunction(
	`/${Collections.evaluations}/{evaluationId}`,
	onDocumentUpdated,
	updateEvaluation,
	'updateEvaluation',
	{ memory: HOT_TRIGGER_MEMORY, maxInstances: TRIGGER_MAX_INSTANCES.ratingWrite },
);

// Results functions
exports.updateResultsSettings = createFirestoreFunction(
	`/${Collections.resultsTriggers}/{statementId}`,
	onDocumentWritten,
	updateResultsSettings,
	'updateResultsSettings',
);

// This handles evaluation-based chosen option updates (different from statement creation)
exports.onSetChoseBySettings = createFirestoreFunction(
	`/${Collections.choseBy}/{statementId}`,
	onDocumentWritten,
	updateChosenOptions,
	'onSetChoseBySettings',
);

// Voting and approval functions
exports.addVote = createFirestoreFunction(
	'/votes/{voteId}',
	onDocumentWritten,
	updateVote,
	'addVote',
	{ maxInstances: TRIGGER_MAX_INSTANCES.voteWrite },
);

exports.updateDocumentApproval = createFirestoreFunction(
	`/${Collections.approval}/{approvalId}`,
	onDocumentWritten,
	updateApprovalResults,
	'updateDocumentApproval',
);

exports.setImportanceToStatement = createFirestoreFunction(
	`/${Collections.importance}/{importanceId}`,
	onDocumentWritten,
	setImportanceToStatement,
	'setImportanceToStatement',
);

exports.updateAgrees = createFirestoreFunction(
	`/${Collections.agrees}/{agreeId}`,
	onDocumentWritten,
	updateAgrees,
	'updateAgrees',
);

// Popper-Hebbian functions
exports.analyzeFalsifiability = analyzeFalsifiability;
exports.refineIdea = refineIdea;
exports.onEvidencePostCreate = onEvidencePostCreate;
exports.onEvidencePostUpdate = onEvidencePostUpdate;
exports.onVoteUpdate = legacyStatementTriggers.onVoteUpdate;
exports.summarizeLink = summarizeLink;
exports.improveProposalWithAI = improveProposalWithAI;

// Room Assignment functions
exports.createRoomAssignments = wrapAuthedHttpFunction(createRoomAssignments);
exports.notifyRoomParticipants = wrapAuthedHttpFunction(notifyRoomParticipants);
exports.getRoomAssignments = wrapAuthedHttpFunction(getRoomAssignments);
exports.getMyRoomAssignment = wrapAuthedHttpFunction(getMyRoomAssignment);
exports.deleteRoomAssignments = wrapAuthedHttpFunction(deleteRoomAssignments);

// Split Joined Option functions
exports.splitJoinedOption = wrapAuthedHttpFunction(splitJoinedOption);
exports.getOptionsExceedingMax = wrapAuthedHttpFunction(getOptionsExceedingMax);
exports.getAllOptionsWithMembers = wrapAuthedHttpFunction(getAllOptionsWithMembers);
exports.clearAllRoomsForParent = wrapAuthedHttpFunction(clearAllRoomsForParent);
exports.cleanupDuplicateRoomSettings = wrapAdminHttpFunction(cleanupDuplicateRoomSettings);

// Discussion Summarization
exports.summarizeDiscussion = summarizeDiscussion;

// Dynamic OG Tags for social media sharing
exports.serveOgTags = serveOgTags;
// Join app share routes (/q/**, /m/**) — per-question link previews + app shell
exports.serveJoinShareRoutes = serveJoinShareRoutes;

// Google Docs Import
exports.importGoogleDoc = wrapAuthedHttpFunction(importGoogleDoc);

// Document Version AI Processing (for Sign app - uses 540s timeout vs Vercel's 30s limit)
exports.processVersionAI = wrapAuthedMemoryIntensiveHttpFunction(processVersionAI);

// Sign Document Report AI narrative (for Sign app - uses 540s timeout vs Vercel's 30s limit)
exports.generateDocumentReportAI = wrapAuthedMemoryIntensiveHttpFunction(generateDocumentReportAI);

// Suggestion Refinement AI (per-suggestion synthesis + improvement from comments)
exports.processRefinementAI = wrapAuthedMemoryIntensiveHttpFunction(
	processRefinementAI,
	RATE_BUDGETS.processRefinementAI,
);

// Auto-Generate Version on Suggestion Threshold
exports.onSuggestionCreatedAutoGenerate = createFirestoreFunction(
	`/${Collections.suggestions}/{suggestionId}`,
	onDocumentCreated,
	onSuggestionCreatedAutoGenerate,
	'onSuggestionCreatedAutoGenerate',
);

// Integration of Similar Statements
exports.findSimilarForIntegration = findSimilarForIntegration;
exports.executeIntegration = executeIntegration;
exports.reverseIntegration = reverseIntegrationCallable;

// Top Answers admin panel
exports.recomputeTopOptions = recomputeTopOptions;
exports.reconcileEvaluatorCount = reconcileEvaluatorCount;

// Statement search (home, subscriptions, whole tree; lexical + semantic)
exports.searchStatements = searchStatements;
exports.getAnswerBatch = getAnswerBatch;

// Question "search by meaning" (MC survey question picker; admin scope only)
exports.searchQuestionsByMeaning = searchQuestionsByMeaning;

// Bulk Idea Synthesis
exports.synthesizeIdeasPreview = synthesizeIdeasPreview;
exports.synthesizeIdeasExecute = synthesizeIdeasExecute;
exports.regenerateSynthesisProposal = regenerateSynthesisProposal;

// Embedding Operations (for vector-based similarity search)
exports.generateBulkEmbeddings = wrapAdminHttpFunction(generateBulkEmbeddings);
exports.getEmbeddingStatus = wrapAdminHttpFunction(getEmbeddingStatus);
exports.regenerateEmbedding = wrapAdminHttpFunction(regenerateEmbedding);
exports.deleteEmbedding = wrapAdminHttpFunction(deleteEmbedding);

// Polarization Index Migration (for recalculating with demographic data)
exports.recalculatePolarizationIndexForStatement = wrapAdminHttpFunction(
	async (req: Request, res: Response) => {
		const { statementId } = req.body;
		if (!statementId) {
			res.status(400).json({ error: 'statementId is required' });

			return;
		}
		const result = await recalculatePolarizationIndexForStatement(statementId);
		res.json(result);
	},
);

exports.recalculatePolarizationIndexForParent = wrapAdminHttpFunction(
	async (req: Request, res: Response) => {
		const { parentId } = req.body;
		if (!parentId) {
			res.status(400).json({ error: 'parentId is required' });

			return;
		}
		const result = await recalculatePolarizationIndexForParent(parentId);
		res.json(result);
	},
);

exports.recalculatePolarizationIndexForGroup = wrapAdminHttpFunction(
	async (req: Request, res: Response) => {
		const { topParentId } = req.body;
		if (!topParentId) {
			res.status(400).json({ error: 'topParentId is required' });

			return;
		}
		const result = await recalculatePolarizationIndexForGroup(topParentId);
		res.json(result);
	},
);

// Paragraph Version Control (MVP) - Sign app
exports.fn_createReplacementQueueItem = legacyStatementTriggers.fn_createReplacementQueueItem;
exports.fn_updateQueueConsensus = legacyStatementTriggers.fn_updateQueueConsensus;
exports.fn_pruneVersionHistory = legacyStatementTriggers.fn_pruneVersionHistory;
exports.fn_notifyAdminReplacementPending = fn_notifyAdminReplacementPending;
exports.fn_autoRemoveParagraph = legacyStatementTriggers.fn_autoRemoveParagraph;
exports.fn_autoAddParagraph = legacyStatementTriggers.fn_autoAddParagraph;
exports.fn_syncParagraphChildrenToDescription =
	legacyStatementTriggers.fn_syncParagraphChildrenToDescription;
exports.fn_syncOptionMembersToSheet = legacyStatementTriggers.fn_syncOptionMembersToSheet;
exports.fn_removeUserFromSheet = fn_removeUserFromSheet;
exports.fn_backupJoinFormSubmission = fn_backupJoinFormSubmission;
exports.fn_backupOptionMembership = legacyStatementTriggers.fn_backupOptionMembership;
exports.fn_reconcileJoinSheet = fn_reconcileJoinSheet;
exports.fn_syncSubmissionToSheet = fn_syncSubmissionToSheet;
exports.fn_joinOption = fn_joinOption;
exports.getSheetServiceAccountEmail = getSheetServiceAccountEmail;
exports.testSheetAccess = testSheetAccess;
exports.createOrganizerSuggestion = createOrganizerSuggestion;
exports.resolveJoinIntents = resolveJoinIntents;
exports.fn_createJoinDelegateInvite = fn_createJoinDelegateInvite;
exports.fn_acceptJoinDelegateInvite = fn_acceptJoinDelegateInvite;
exports.fn_revokeJoinDelegate = fn_revokeJoinDelegate;
// Join cascade delete of a sub-question or an answer with everything under it
exports.fn_joinDeleteStatementTree = fn_joinDeleteStatementTree;
exports.fn_onJoinDelegateInvitationCreated = fn_onJoinDelegateInvitationCreated;
// Peer reward: author marks a comment helpful → commenter earns 1 credit
exports.fn_onCommentVerdictWritten = fn_onCommentVerdictWritten;

// ── Organizations (WizCol Studio) ──
exports.fn_createOrganization = fn_createOrganization;
exports.fn_inviteOrgMember = fn_inviteOrgMember;
exports.fn_acceptOrgInvite = fn_acceptOrgInvite;
exports.fn_removeOrgMember = fn_removeOrgMember;
exports.fn_revokeOrgInvite = fn_revokeOrgInvite;
exports.fn_resendOrgInvite = fn_resendOrgInvite;
exports.fn_createOrgStatement = fn_createOrgStatement;
// Adding a question that already exists to an organization's board
exports.fn_linkOrgStatement = fn_linkOrgStatement;
exports.fn_renameOrgActivity = fn_renameOrgActivity;
exports.fn_unlinkOrgStatement = fn_unlinkOrgStatement;
// How many people answered a linked crowd survey (MC's own numbers)
exports.fn_studioSurveyStats = fn_studioSurveyStats;
exports.fn_studioSignStats = fn_studioSignStats;

// ── WizCol Studio: Process (תהליך) ──
exports.fn_studioProcessCreate = fn_studioProcessCreate;
exports.fn_studioProcessUpdate = fn_studioProcessUpdate;
exports.fn_studioProcessStageSave = fn_studioProcessStageSave;
exports.fn_studioProcessStageRemove = fn_studioProcessStageRemove;
exports.fn_studioProcessResolveRef = fn_studioProcessResolveRef;
exports.fn_studioProcessLinkActivity = fn_studioProcessLinkActivity;
exports.fn_studioProcessUnlinkActivity = fn_studioProcessUnlinkActivity;
exports.fn_studioActivityExport = fn_studioActivityExport;

// ── "Start a question with AI" (WizCol Studio) ──
exports.fn_studioPlanStart = fn_studioPlanStart;
exports.fn_studioPlanMessage = fn_studioPlanMessage;
exports.fn_studioPlanBuild = fn_studioPlanBuild;
exports.fn_studioPlanRate = fn_studioPlanRate;
exports.fn_studioScheduledActionUpsert = fn_studioScheduledActionUpsert;
exports.fn_studioScheduledActionCancel = fn_studioScheduledActionCancel;
// The Draft tool: a document written from the top suggestions of source activities
exports.fn_studioDraftFromResults = fn_studioDraftFromResults;
exports.fn_studioSetDocumentStatus = fn_studioSetDocumentStatus;
// Starting suggestions for a crowd survey (no cold start)
exports.fn_studioSeedOptions = fn_studioSeedOptions;
// Keeps an MC survey's status in step with its question's run state
// (manual Open/Freeze/Close from Studio, Join, or the scheduler).
exports.mirrorQuestionStatusToSurvey = legacyStatementTriggers.mirrorQuestionStatusToSurvey;

// --------------------------
// SCHEDULED FUNCTIONS
// --------------------------

// Scheduled function to clean up stale FCM tokens (runs daily at 3:00 AM UTC)
exports.cleanupStaleTokens = cleanupStaleTokens;

// Studio facilitator actions (open/freeze/close/reminder) due now — every 5 min
exports.studioScheduledActionSweep = studioScheduledActionSweep;
// Learning loop: participation outcome 30 days after an AI-built plan — daily
exports.studioPlanOutcomeSnapshot = studioPlanOutcomeSnapshot;

// HTTP endpoint for manual token cleanup (admin auth required)
exports.manualTokenCleanup = wrapAdminHttpFunction(async (req: Request, res: Response) => {
	const result = await performTokenCleanup();
	res.json(result);
});

// --------------------------
// ENGAGEMENT SYSTEM (Phase 1)
// --------------------------

// Scheduled function to update streaks daily at 00:05 UTC
exports.calculateStreaks = calculateStreaks;

// HTTP endpoint for manual streak calculation (admin auth required)
exports.manualStreakCalculation = wrapAdminHttpFunction(async (req: Request, res: Response) => {
	const result = await performStreakCalculation();
	res.json(result);
});

// HTTP endpoint to seed default credit rules into Firestore (admin auth required)
exports.seedCreditRules = wrapAdminHttpFunction(async (req: Request, res: Response) => {
	const seeded = await seedDefaultCreditRules();
	res.json({ seeded, message: `Seeded ${seeded} new credit rules` });
});

// HTTP endpoint for tracking daily login (called by client on app open).
// This is a per-user endpoint, NOT an admin one: it only requires a valid
// Firebase ID token and always tracks the *authenticated* user (the token uid),
// never a userId supplied in the request body.
exports.trackDailyLogin = wrapHttpFunction(async (req: Request, res: Response) => {
	const uid = await verifyAuthToken(req, res);
	if (!uid) return;

	const { sourceApp } = req.body ?? {};
	await trackDailyLogin(uid, sourceApp || 'main');
	res.json({ success: true });
});

// Notification Queue Processor - Firestore trigger on new queue items (Phase 2)
exports.onNotificationQueued = createFirestoreFunction(
	`/${Collections.notificationQueue}/{queueItemId}`,
	onDocumentCreated,
	async (event: Parameters<Parameters<typeof onDocumentCreated>[1]>[0]) => {
		if (!event.data) return;
		const item = event.data.data() as NotificationQueueItem;
		const queueItemId = event.params.queueItemId;
		await processQueueItem(queueItemId, item);
	},
	'onNotificationQueued',
	{ maxInstances: TRIGGER_MAX_INSTANCES.ratingSideEffect },
);

// HTTP endpoint to manually process pending notification queue items (admin auth required)
exports.processNotificationQueue = wrapAdminHttpFunction(async (req: Request, res: Response) => {
	const result = await processPendingQueueItems();
	res.json(result);
});

// ENGAGEMENT SYSTEM (Phase 3 - Digests)
// --------------------------------------

// Scheduled function: daily digest (every hour, checks per-user timezone)
exports.sendDailyDigests = sendDailyDigests;

// Scheduled function: weekly digest (daily at 10:00 UTC, checks per-user day preference)
exports.sendWeeklyDigests = sendWeeklyDigests;
exports.sendLargeQuestionDigests = sendLargeQuestionDigests;
exports.sendResearchDigests = sendResearchDigests;

// HTTP endpoint for manual daily digest processing (admin auth required)
exports.manualDailyDigest = wrapAdminHttpFunction(async (req: Request, res: Response) => {
	const hour = req.body?.hour ?? new Date().getUTCHours();
	const result = await processDailyDigests(hour);
	res.json(result);
});

// HTTP endpoint for manual weekly digest processing (admin auth required)
exports.manualWeeklyDigest = wrapAdminHttpFunction(async (req: Request, res: Response) => {
	const result = await processWeeklyDigests();
	res.json(result);
});

// --------------------------
// ADMIN STATS (KPI Aggregation)
// --------------------------

// Scheduled function: refresh user count daily at 00:10 UTC
import { onSchedule } from 'firebase-functions/v2/scheduler';

export const refreshUserStats = onSchedule(
	{
		schedule: '10 0 * * *',
		timeZone: 'UTC',
		...functionConfig,
		timeoutSeconds: 300,
	},
	async () => {
		await performUserStatsRefresh();
	},
);

// Settles the counters kept off busy documents: the sharded rating, vote and
// join stats, and the question document's copies of its member and rater counts.
export const syncCountersSchedule = onSchedule(
	{
		schedule: 'every 10 minutes',
		timeZone: 'UTC',
		...functionConfig,
		timeoutSeconds: 300,
	},
	async () => {
		const [stats, copies] = await Promise.allSettled([
			drainAdminStatShards(),
			syncQuestionCounterCopies(),
		]);
		[stats, copies].forEach((result) => {
			if (result.status === 'rejected') {
				logError(result.reason, { operation: 'scheduled.syncCountersSchedule' });
			}
		});
	},
);

// Ship 2 — async-synthesis job model.
// `synthesisJobStart` and `synthesisJobCancel` are callables that gate on
// the SYNTHESIS_ASYNC_JOB_MODE flag. The Firestore-write dispatcher routes
// jobs through their phases. The heartbeat sweep recovers stuck jobs every
// 5 min. The existing synchronous `synthesizeIdeasPreview` is unchanged —
// clients pick which entry point to call.
export { synthesisJobStart, synthesisJobCancel } from './synthesis/asyncJob/fn_synthesisJobStart';
export { fn_synthesisHeartbeatSweep } from './synthesis/asyncJob/fn_synthesisHeartbeatSweep';
export { fn_synthesisBulkFlush } from './synthesis/scheduled/fn_synthesisBulkFlush';
export { fn_synthesisReJudge } from './synthesis/scheduled/fn_synthesisReJudge';
export { fn_synthesisRecover } from './synthesis/scheduled/fn_synthesisRecover';

import { dispatchSynthesisJobWrite } from './synthesis/asyncJob/fn_synthesisJobDispatch';

exports.synthesisJobDispatch = createFirestoreFunction(
	'/synthesisJobs/{jobId}',
	onDocumentWritten,
	dispatchSynthesisJobWrite,
	'synthesisJobDispatch',
);

// Ship 3a — cluster-aware polarization scheduled flusher.
// Runs every 1 minute, drains `_clusterRecomputeQueue`, recomputes synth
// cluster aggregates + polarization indexes. No-ops when the
// SYNTHESIS_CLUSTER_AWARE_POLARIZATION flag is OFF (drains queue without
// acting). See plans/synthesis-100k-living-synth.md, Ship 3 §"Trigger 3" /
// "Debounced flusher".
export { fn_clusterRecomputeFlush } from './synthesis/liveSynth/fn_clusterRecomputeFlush';
export { fn_nightlyClusterReconcile } from './condensation/fn_nightlyClusterReconcile';

// Ship 3b — live-synth attach/spawn/dissolve triggers.
// Both are gated by the SYNTHESIS_LIVE_SYNTH_ENABLED flag and exit
// immediately at handler entry when OFF. The handlers themselves live in
// `synthesis/liveSynth/onOptionCreateLive.ts` and `onOptionUpdateLive.ts`.
// See plans/synthesis-100k-living-synth.md, Ship 3 §"Trigger 1" / "Trigger 2".
import { liveSynthOnOptionCreate } from './synthesis/liveSynth/onOptionCreateLive';
import { liveSynthOnOptionUpdate } from './synthesis/liveSynth/onOptionUpdateLive';
import { deleteEmbeddingDoc, syncEmbeddingParent } from './services/statement-embedding-store';
import {
	deleteQuestionEmbedding,
	syncQuestionEmbedding,
} from './services/question-embedding-store';

exports.liveSynthOnOptionCreate = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentCreated,
	async (event: { data?: { data: () => unknown } }) => {
		if (!event.data) return;
		await liveSynthOnOptionCreate(event.data.data());
	},
	'liveSynthOnOptionCreate',
	{ memory: HOT_TRIGGER_MEMORY, maxInstances: TRIGGER_MAX_INSTANCES.statementCreate },
);

exports.liveSynthOnOptionUpdate = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentUpdated,
	async (event: { data?: { before: { data: () => unknown }; after: { data: () => unknown } } }) => {
		if (!event.data) return;
		const before = event.data.before.data();
		const after = event.data.after.data();
		if (isAccessScopeOnlyWrite(before, after)) return;
		await Promise.all([
			// Same ride: only an access or parent change does any reading here.
			restampOnAccessChange(before as Statement, after as Statement),
			// Rides on this trigger (it already fires on every statement update)
			// rather than adding another per-update function: vector search
			// pre-filters by parentId, so the embedding doc follows a moved statement.
			syncEmbeddingParent(before, after),
			// Same ride for question vectors (search by meaning): re-embed on a
			// text edit, follow a move or hide. No reads unless a question changed.
			syncQuestionEmbedding(before, after),
			liveSynthOnOptionUpdate(before, after),
		]);
	},
	'liveSynthOnOptionUpdate',
	{ memory: HOT_TRIGGER_MEMORY, maxInstances: TRIGGER_MAX_INSTANCES.statementWrite },
);

// Living-only synthesis (Day 1–5). All entry points flow into `runSinglePipeline`.
import { liveSynthOnOptionEvaluationChange } from './synthesis/liveSynth/onOptionEvaluationChange';

exports.liveSynthOnOptionEvaluationChange = createFirestoreFunction(
	`/${Collections.statements}/{statementId}`,
	onDocumentUpdated,
	async (event: { data?: { before: { data: () => unknown }; after: { data: () => unknown } } }) => {
		if (!event.data) return;
		if (isAccessScopeOnlyWrite(event.data.before.data(), event.data.after.data())) return;
		await liveSynthOnOptionEvaluationChange(event.data.before.data(), event.data.after.data());
	},
	'liveSynthOnOptionEvaluationChange',
	{ memory: HOT_TRIGGER_MEMORY, maxInstances: TRIGGER_MAX_INSTANCES.statementWrite },
);

export { processSynthesisQueue } from './synthesis/queue/processSynthesisQueue';
export { synthesizeNow } from './synthesis/admin/fn_synthesizeNow';
export { claimRegistryFirstRun } from './synthesis/admin/fn_claimRegistryFirstRun';
export { reCluster } from './synthesis/admin/fn_reCluster';
export { globalCluster } from './synthesis/admin/fn_globalCluster';
export { rebuildThemes } from './synthesis/themeRebuild/fn_rebuildThemes';
export { reEmbedQuestion } from './synthesis/admin/fn_reEmbedQuestion';
export { synthesizeSelected } from './synthesis/admin/fn_synthesizeSelected';
export { rejudgeGrayBand } from './synthesis/admin/fn_rejudgeGrayBand';
export { saveSynthesisSettings } from './synthesis/admin/fn_saveSynthesisSettings';
export {
	synthesisPause,
	synthesisResume,
	synthesisCancel,
} from './synthesis/admin/fn_synthesisControl';

// HTTP endpoint for one-time historical backfill (admin auth required)
exports.backfillAdminStats = wrapAdminHttpFunction(backfillAdminStats);

// HTTP endpoint for manual user stats refresh (admin auth required)
exports.manualRefreshUserStats = wrapAdminHttpFunction(async (req: Request, res: Response) => {
	const result = await performUserStatsRefresh();
	res.json(result);
});

// HTTP endpoint for the new topic-cluster pipeline (admin-triggered, on-demand).
// Replaces the scheduled sweep above. See functions/src/services/topic-cluster/.
// Pipeline loads many statements + 1536-d embeddings + UMAP/DBSCAN + OpenAI SDK
// in one request — needs more memory than the 256 MiB default and a longer timeout.
exports.triggerTopicClusterPipeline = wrapAdminHttpFunction(triggerTopicClusterPipeline, {
	memory: '1GiB',
	timeoutSeconds: 540,
});

// AI-ready strategic-report export. May trigger the topic-cluster pipeline as a
// dependency, plus runs an LLM topic-grouping pass — needs the same memory/
// timeout profile as triggerTopicClusterPipeline.
exports.strategicExport = wrapAdminHttpFunction(strategicExport, {
	memory: '1GiB',
	timeoutSeconds: 540,
});

// Privacy-preserving user-data export. Reads all options + every user's raw
// evaluations and demographic answers, aggregates with k-anonymity suppression
// server-side, and returns only the anonymized result. Large deliberations mean
// heavier reads/aggregation, so it gets a raised memory/timeout profile.
exports.privacyExport = wrapAdminHttpFunction(privacyExport, {
	memory: '1GiB',
	timeoutSeconds: 540,
});

// Condensation / Grouped Suggestions — non-destructive clustering on demand,
// evaluation aggregation writeback, and stale-marking trigger.
exports.runCondensation = runCondensation;
exports.onEvaluationChangeRecomputeCondensationClusters =
	onEvaluationChangeRecomputeCondensationClusters;
exports.onStatementCreatedMarkCondensationStale =
	legacyStatementTriggers.onStatementCreatedMarkCondensationStale;
exports.suggestClusterTitle = suggestClusterTitle;
exports.mergeClusters = mergeClusters;
exports.evaluationDriftCorrection = evaluationDriftCorrection;

// Per-survey backup pipeline (scheduled + manual)
export { backupSurveyOnRequest } from './backups/backupSurveyOnRequest';
export { scheduledDailyBackups } from './backups/scheduledDailyBackups';
export { backupSurveyCallable } from './backups/backupSurveyCallable';

// Moderation: purging a banned member's votes deletes documents belonging to
// someone else, so it cannot be a client write once /evaluations is owner-only.
export { removeUserEvaluations } from './fn_removeUserEvaluations';

// Agora classroom deliberative game — session lifecycle
export {
	agoraCreateSession,
	agoraProvisionCivicSessions,
	agoraUpdateCivicFlow,
	agoraRerateStances,
	agoraJoinSession,
	agoraAdvanceStage,
	agoraUpdateStagePlan,
	agoraRewordQuestion,
	agoraGradeValueIdentification,
	agoraWritingAssistant,
	agoraSetRound,
	agoraSetBallotGoalOnly,
	agoraChallengeTurn,
	agoraResolveSuggestion,
	agoraCharacterReview,
	agoraEstimateReception,
	agoraGenerateTopicPackage,
	agoraSessionSweep,
	agoraAdminManageSchool,
	agoraRequestAccess,
	agoraManageAccess,
	agoraAdminOpenClass,
	agoraJoinClass,
	agoraTeacherRoster,
	agoraTeacherConsole,
	agoraTeacherClass,
	agoraTeacherMessage,
	agoraModerateStatement,
	agoraCheckLanguage,
	agoraSetBannedWords,
	agoraSceneMaterials,
	agoraAskMaterials,
	agoraSupervisorConsole,
	agoraTeacherHeartbeat,
	agoraAdminBackfillTeacherAggregates,
	agoraDealNotes,
	agoraRemoveParticipant,
	agoraResolveRejoin,
	agoraLibraryAccess,
	agoraLibraryCreateTag,
	agoraLibraryPublish,
	agoraLibraryUnpublish,
	agoraLibraryUse,
	agoraLibraryTranslate,
	agoraLibraryRate,
	agoraLibraryModerate,
	agoraLibraryGenerateCover,
	agoraLibraryPost,
	agoraLibraryHidePost,
	agoraLibraryReport,
	agoraLibraryResolveReport,
	agoraLibraryMergeTags,
	onAgoraLibraryReportCreated,
	agoraTopicAccess,
	onAgoraEvaluationWritten,
	onAgoraProposalWritten,
	onAgoraSessionFinished,
	agoraCheckStationLink,
	agoraMintStationHandoff,
} from './agora';

// Linked stations: a one-time code from Agora redeemed for a sign-in in another app
export { redeemAppHandoff } from './handoff/fn_redeemAppHandoff';

// Israeli Odyssey — the voyage that opens onto the civic Agora deliberations
export {
	odysseyMintAgoraHandoff,
	odysseyDigestUnsubscribe,
	sendOdysseyDigests,
	odysseyFeedbackSubmit,
	odysseyTranslateGame,
} from './odyssey';

export { covenantWorkflow } from './fn_covenant';

// join-class classroom engine (lane C1 adds its callables inside ./classroom only)
export * from './classroom';

// Feedback tab: store what a user sent and email it
export { submitAppFeedback } from './appFeedback';

// Tables (table assignment): host + participant callables
export * from './tableAssignment';

export { deliberation, updateDeliberations } from './deliberation/functions';
exports.queueDeliberation = legacyStatementTriggers.queueDeliberation;
export { createAgreementHandoff, redeemAgreementHandoff } from './deliberation/handoff';

// Small WebP copy of each statement image, for cards (region me-central1, with the bucket)
export { onStatementImageUploaded } from './images/fn_imageThumbnail';
