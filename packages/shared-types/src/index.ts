// Base types and utilities
export {
	StatementType,
	DeliberativeElement,
	QuestionStage,
	Access,
	membersAllowed,
	QuestionType,
	QuestionStagesType,
	DocumentType,
	DeliberationType,
	StepType,
	Screen,
	SortType,
	QuestionStep,
	ThemeStyle,
	DialogicType,
	EvidenceRelation,
	EvidenceStatus,
	Visibility,
} from './models/TypeEnums';
export { isMember, maxKeyInObject, getRandomUID } from './models/TypeUtils';
export { functionConfig } from './models/ConfigFunctions';

// Agreement models
export type {
	Agreement,
	AgreeDisagree,
	Agree,
	Importance,
	DocumentApproval,
	DocumentImportance,
} from './models/agreement/Agreement';

export {
	AgreementSchema,
	AgreeDisagreeSchema,
	AgreeSchema,
	ImportanceSchema,
	DocumentApprovalSchema,
	DocumentImportanceSchema,
	AgreeDisagreeEnum,
} from './models/agreement/Agreement';

// Approval models
export type { Approval } from './models/approval/Approval';
export { ApprovalSchema } from './models/approval/Approval';

// Suggestion models
export type { Suggestion, TypingStatus } from './models/suggestion/suggestionModel';
export { SuggestionSchema, TypingStatusSchema } from './models/suggestion/suggestionModel';

// Refinement models
export type { RefinementState, RefinementPhase } from './models/suggestion/refinementModel';
export { RefinementStateSchema, RefinementPhaseEnum } from './models/suggestion/refinementModel';

// ChoseBy models
export type { ChoseBy } from './models/choseBy/ChoseByTypes';

export {
	ChoseBySchema,
	CutoffType,
	ChoseByEvaluationType,
	defaultChoseBySettings,
} from './models/choseBy/ChoseByTypes';

// Document models
export type { DocumentSigns, Signature } from './models/document/index';

export { DocumentSignsSchema, SignatureSchema, SignatureType } from './models/document/index';

// Evaluation models
export type {
	Evaluation,
	Evaluator,
	StatementEvaluation,
	StatementEvaluationSettings,
	UserEvaluation,
	UserEvaluationSchema,
} from './models/evaluation/Evaluation';

// Cluster evaluation provenance (grouped suggestions feature)
export type { ClusterEvaluationLink } from './models/evaluation/ClusterEvaluationLink';
export {
	ClusterEvaluationLinkSchema,
	getClusterEvaluationLinkId,
} from './models/evaluation/ClusterEvaluationLink';

export {
	EvaluationSchema,
	EvaluatorSchema,
	StatementEvaluationSchema,
	StatementEvaluationSettingsSchema,
	SelectionFunction,
	EvaluationUI,
} from './models/evaluation/Evaluation';

// Per-question participation marker (server-only; backs the evaluator count)
export type { EvaluationParticipant } from './models/evaluation/EvaluationParticipant';
export {
	EvaluationParticipantSchema,
	getEvaluationParticipantId,
} from './models/evaluation/EvaluationParticipant';

// Invitation models
export type { Invitation } from './models/invitation/Invitation';
export { InvitationSchema } from './models/invitation/Invitation';

// Admin Invitation models
export type {
	AdminInvitation,
	ViewerLink,
	DocumentCollaborator,
} from './models/adminInvitation/AdminInvitation';

export {
	AdminInvitationSchema,
	ViewerLinkSchema,
	DocumentCollaboratorSchema,
	AdminPermissionLevel,
	AdminInvitationStatus,
	hasPermissionLevel,
	INVITATION_EXPIRY,
} from './models/adminInvitation/AdminInvitation';

// Join Delegate models (per-question solution-editing delegation in the join app)
export type {
	JoinDelegatePermissions,
	JoinDelegateInvitation,
	JoinDelegate,
} from './models/joinDelegate';

export {
	JoinDelegateInvitationStatus,
	JoinDelegatePermissionsSchema,
	JoinDelegateInvitationSchema,
	JoinDelegateSchema,
	JOIN_DELEGATE_INVITE_EXPIRY_MS,
	getJoinDelegateId,
} from './models/joinDelegate';

// WizCol Studio — consultant organizations (tenants that own top questions)
export type {
	Organization,
	OrganizationMember,
	OrganizationInvitation,
	OrganizationActivity,
} from './models/organization';

export {
	OrganizationRole,
	OrganizationStatus,
	OrganizationInvitationStatus,
	OrganizationSchema,
	OrganizationMemberSchema,
	OrganizationInvitationSchema,
	OrganizationActivitySchema,
	ORG_INVITE_EXPIRY_MS,
	ORG_ADMIN_ROLES,
	getOrganizationMemberId,
	getOrganizationActivityId,
} from './models/organization';

// Per-question participation funnel (server-maintained)
export type { QuestionProgress, QuestionParticipation, CounterProgress } from './models/progress';

export {
	QuestionProgressSchema,
	QuestionParticipationSchema,
	getQuestionParticipationId,
	isCounterCopyDue,
	resolveMemberCount,
	resolveViewCount,
} from './models/progress';

// WizCol Studio — "Start a question with AI": plan sessions, diagnosis, scheduled actions
export * from './models/studio';
export type { AnswerModeration } from './models/statement/answerModeration';
export {
	AnswerModerationSchema,
	ANSWER_MODERATION_REASON,
	isAnswerHeldByModeration,
} from './models/statement/answerModeration';

// MassConsensus models
export type {
	MassConsensusMember,
	MassConsensusProcess,
	MassConsensusStage,
	ExplanationConfig,
	PostActionConfig,
	ExplanationDisplayMode,
} from './models/massConsensus/massConsensusModel';

export {
	MassConsensusPageUrls,
	MassConsensusPageUrlsSchema,
	MassConsensusMemberSchema,
	MassConsensusProcessSchema,
	MassConsensusStageSchema,
	MassConsensusStageType,
	MassConsensusStageTypeSchema,
	ExplanationConfigSchema,
	PostActionConfigSchema,
	ExplanationDisplayModeSchema,
	defaultStageTemplates,
} from './models/massConsensus/massConsensusModel';

// Notification models
export type {
	NotificationType,
	ReadContext,
	NotificationReadStatusType,
} from './models/notification/Notification';
export {
	NotificationSchema,
	NotificationReadStatusSchema,
} from './models/notification/Notification';
export type {
	NotificationSettings,
	QuietHours,
	ChannelSwitches,
	PerAppNotificationSettings,
	OdysseyDigestSettings,
} from './models/notification/NotificationSettings';
export {
	NotificationSettingsSchema,
	QuietHoursSchema,
	ChannelSwitchesSchema,
	PerAppNotificationSettingsSchema,
	OdysseyDigestSettingsSchema,
	ODYSSEY_DIGEST_MAX_HOURS,
	createDefaultNotificationSettings,
} from './models/notification/NotificationSettings';
export type { AnswerNoticeState, NoticeCapSlot } from './models/notification/AnswerNotice';
export { AnswerNoticeStateSchema, NoticeCapSlotSchema } from './models/notification/AnswerNotice';

// Question models
export type { QuestionSettings } from './models/question/QuestionType';
export { QuestionSettingsSchema } from './models/question/QuestionType';

// Compound Question models
export type {
	CompoundSettings,
	StatementLocked,
	LockedTitle,
	SignDocumentLink,
	PhaseHistoryEntry,
} from './models/question/CompoundQuestionTypes';

export {
	CompoundPhase,
	CompoundSettingsSchema,
	StatementLockedSchema,
	LockedTitleSchema,
	SignDocumentLinkSchema,
	PhaseHistoryEntrySchema,
} from './models/question/CompoundQuestionTypes';

// Results models
export type { Results, ResultsSettings } from './models/results/Results';
export {
	ResultsBy,
	CutoffBy,
	ResultsSettingsSchema,
	defaultResultsSettings,
} from './models/results/Results';

// Stage models
export { StageSelectionType } from './models/stage/stageTypes';

// Paragraph models
export type { Paragraph, ListType } from './models/paragraph/paragraphModel';

export { ParagraphSchema, ListTypeSchema, ParagraphType } from './models/paragraph/paragraphModel';

// Statement models
export type { SimpleStatement } from './models/statement/SimpleStatement';

export { SimpleStatementSchema } from './models/statement/SimpleStatement';
export { statementToSimpleStatement } from './models/statement/statementToSimple';
export { getImageSources, type ImageSources } from './models/statement/imageSources';
export type {
	StatementSettings,
	JoinFormField,
	JoinFormFieldType,
	JoinFormDestination,
	JoinFormConfig,
	JoinResolutionPhase,
	JoinResolutionConfig,
	ActivationThreshold,
	CondensationConfig,
	CondensationLevel,
	CondensationSurfaceVisibility,
	CondensationVisibility,
	ViewLayers,
	QuestionStatus,
	MapSettings,
	MapSynthVisibility,
	MapDetailLevel,
	MapFilterMetric,
	RatingMode,
	VotingOptionsSource,
	LessonStepKey,
	LessonPlan,
	LessonStatus,
	LessonLook,
	ClassRole,
} from './models/statement/StatementSettings';

export {
	StatementSettingsSchema,
	RatingModeSchema,
	VotingOptionsSourceSchema,
	evaluationType,
	JoinFormFieldSchema,
	JoinFormFieldTypeSchema,
	JoinFormDestinationSchema,
	JoinFormConfigSchema,
	JoinResolutionPhaseSchema,
	JoinResolutionConfigSchema,
	ActivationThresholdSchema,
	CondensationConfigSchema,
	CondensationLevelSchema,
	CondensationSurfaceVisibilitySchema,
	CondensationVisibilitySchema,
	ViewLayersSchema,
	QuestionStatusSchema,
	MapSettingsSchema,
	MapSynthVisibilitySchema,
	MapDetailLevelSchema,
	MapFilterMetricSchema,
	LessonStepKeySchema,
	LessonPlanSchema,
	LessonStatusSchema,
	LessonLookSchema,
	ClassRoleSchema,
} from './models/statement/StatementSettings';

export type {
	EvaluationScaleEntry,
	EvaluationDirection,
	EvaluationScaleKey,
} from './models/statement/evaluationScale';

export {
	AGREE_DISAGREE_SCALE,
	THREE_POINT_SCALE,
	REACTIONS_SCALE,
	THREE_POINT_STEPS,
	FIVE_POINT_STEPS,
	resolveEvaluationScaleKey,
	getEvaluationScale,
	getEvaluationRange,
	isValidEvaluationValue,
	getEvaluationEntry,
} from './models/statement/evaluationScale';

export type { JoinFormSubmission } from './models/statement/JoinFormSubmission';

export {
	JoinFormSubmissionSchema,
	JOIN_FORM_SUBMISSIONS_SUBCOLLECTION,
} from './models/statement/JoinFormSubmission';

export type {
	JoinFormSubmissionHistoryEntry,
	JoinFormSubmissionHistoryOperation,
	JoinFormSubmissionHistoryRole,
	JoinFormSubmissionHistoryRetention,
	JoinFormMembershipSnapshot,
} from './models/statement/JoinFormSubmissionHistory';

export {
	JoinFormSubmissionHistoryEntrySchema,
	JoinFormSubmissionHistoryOperationSchema,
	JoinFormSubmissionHistoryRoleSchema,
	JoinFormSubmissionHistoryRetentionSchema,
	JoinFormMembershipSnapshotSchema,
	JOIN_FORM_SUBMISSIONS_HISTORY_COLLECTION,
	JOIN_FORM_SUBMISSIONS_HISTORY_RETENTION_DAYS,
	getJoinFormSubmissionHistoryId,
} from './models/statement/JoinFormSubmissionHistory';

export type {
	JoinResolutionUser,
	JoinResolutionUserStatus,
} from './models/statement/JoinResolutionUser';

export {
	JoinResolutionUserSchema,
	JoinResolutionUserStatusSchema,
	JOIN_RESOLUTION_USERS_SUBCOLLECTION,
} from './models/statement/JoinResolutionUser';
export type {
	StatementSubscription,
	StatementView,
	WaitingMember,
} from './models/statement/StatementSubscription';

export {
	StatementSubscriptionSchema,
	getStatementSubscriptionId,
	StatementViewSchema,
	WaitingMemberSchema,
} from './models/statement/StatementSubscription';

export {
	QuestionNotifyLevel,
	questionNotifyLevelOf,
	isAnswerMuted,
} from './models/statement/notifyLevel';
export type { Statement, LastMessage, StatementMetaData } from './models/statement/StatementTypes';

export {
	LastMessageSchema,
	StatementSchema,
	StatementMetaDataSchema,
} from './models/statement/StatementTypes';
export {
	createBasicStatement,
	createStatementObject,
	createParagraphStatement,
	createParagraphChildStatement,
	statementToParagraph,
	paragraphToFactoryParams,
	createSuggestionStatement,
	defaultStatementSettings,
} from './models/statement/StatementUtils';
export type {
	CreateStatementParams,
	CreateParagraphChildParams,
} from './models/statement/StatementUtils';

// User models
export type { User, Membership, Step, Creator } from './models/user/User';

export {
	UserSchema,
	MembershipSchema,
	StepSchema,
	CreatorSchema,
	LoginType,
} from './models/user/User';
export type { UserSettings, UserData } from './models/user/UserSettings';

export { Role, Languages, userSettingsSchema, UserDataSchema } from './models/user/UserSettings';

export { createSubscription, updateArray } from './controllers/helpers';

// Vote models
export type { Vote, VotingSettings } from './models/vote/votingModel';
export { VoteSchema, getVoteId, VotingSettingsSchema } from './models/vote/votingModel';
export type {
	VotingStageSettings,
	VotingCandidate,
	VotingState,
	VoteWinner,
} from './models/vote/votingStageSettings';
export {
	VotingStageSettingsSchema,
	VotingCandidateSchema,
	VotingStateSchema,
	NO_VOTE,
	VOTE_AGAINST,
	isVoteSentinel,
	ballotTallyIds,
	resolveVotingSelection,
	tallyVotes,
	pickVoteWinner,
} from './models/vote/votingStageSettings';
export type {
	ChallengeOutcome,
	VotingGameState,
	ChallengeResolution,
	SeatedStudent,
} from './models/vote/challengeGame';
export {
	ChallengePhase,
	ChallengeResolvedBy,
	ChallengeOutcomeSchema,
	VotingGameStateSchema,
	resolveChallenge,
	seatOrder,
} from './models/vote/challengeGame';

export type { StatementSnapShot } from './models/statement/StatementSnapShot';
export { statementSnapShotSchema } from './models/statement/StatementSnapShot';
export type {
	StatementHistoryEntry,
	StatementHistorySource,
} from './models/statement/StatementHistoryEntry';
export {
	StatementHistoryEntrySchema,
	StatementHistorySourceSchema,
} from './models/statement/StatementHistoryEntry';

export type {
	UserDemographicQuestion,
	DemographicOption,
	DemographicQuestionScope,
	ExcludedInheritedDemographics,
} from './models/userDemographic/userDemographicModel';
export {
	UserDemographicQuestionType,
	UserDemographicQuestionSchema,
	DemographicOptionSchema,
	DemographicQuestionScopeSchema,
	ExcludedInheritedDemographicsSchema,
	DemographicPresetKey,
	DemographicPresetKeySchema,
} from './models/userDemographic/userDemographicModel';

export { Collections } from './models/collections/collectionsModel';

export type {
	PolarizationIndex,
	AxesItem,
	DemographicGroup,
} from './models/polarizationIndex/polarizationIndexModel';

export {
	PolarizationIndexSchema,
	AxesItemSchema,
	DemographicGroupSchema,
} from './models/polarizationIndex/polarizationIndexModel';

export type { Online } from './models/statement/online';

export { OnlineSchema } from './models/statement/online';

export type { StatementDeletion } from './models/statement/StatementDeletion';

export { StatementDeletionSchema } from './models/statement/StatementDeletion';

export type {
	Questionnaire,
	QuestionnaireQuestion,
} from './models/questionnaire/questionnaireModel';

export {
	QuestionnaireSchema,
	QuestionnaireQuestionSchema,
} from './models/questionnaire/questionnaireModel';

export type {
	FairDivisionSelection,
	FairDivisionUserSelection,
} from './models/statement/fairDivision';

export {
	FairDivisionSelectionSchema,
	FairDivisionUserSelectionSchema,
} from './models/statement/fairDivision';

export type { Feedback } from './models/feedback/feedbackModel';
export { FeedbackSchema } from './models/feedback/feedbackModel';

export {
	RoomSchema,
	RoomSettingsSchema,
	RoomParticipantSchema,
	DemographicTagSchema,
} from './models/rooms/roomsModel';
export type {
	Room,
	RoomSettings,
	RoomParticipant,
	DemographicTag,
} from './models/rooms/roomsModel';

// Survey models
export type {
	Survey,
	SurveySettings,
	SurveyProgress,
	SurveyLogo,
	QuestionOverrideSettings,
	SurveyDemographicPage,
	SurveyDemographicQuestion,
	SurveyDemographicAnswer,
	SurveyExplanationPage,
	SurveyFlowPage,
} from './models/survey/surveyModel';
export {
	SurveySchema,
	SurveySettingsSchema,
	SurveyProgressSchema,
	SurveyLogoSchema,
	SurveyStatus,
	SurveyStatusSchema,
	SuggestionMode,
	SuggestionModeSchema,
	DisplayMode,
	DisplayModeSchema,
	DEFAULT_SURVEY_SETTINGS,
	QuestionOverrideSettingsSchema,
	DEFAULT_QUESTION_OVERRIDE_SETTINGS,
	SurveyDemographicPageSchema,
	SurveyDemographicQuestionSchema,
	SurveyDemographicAnswerSchema,
	SurveyExplanationPageSchema,
	orderPagesAtPosition,
} from './models/survey/surveyModel';

// Survey admin / co-admin models
export type {
	SurveyAdmin,
	SurveyAdminInvitation,
	SurveyAccess,
	SurveyAccessLevel,
} from './models/survey/surveyAdminModel';
export {
	SurveyAdminSchema,
	SurveyAdminInvitationSchema,
	SurveyAdminRole,
	SurveyAdminRoleSchema,
	SurveyAdminInvitationStatus,
	SurveyAdminInvitationStatusSchema,
	INVITABLE_SURVEY_ADMIN_ROLES,
	SURVEY_ADMIN_INVITE_EXPIRY_MS,
	MAX_PENDING_SURVEY_ADMIN_INVITES,
	getSurveyAdminId,
	canEditSurvey,
	buildSurveyAccess,
} from './models/survey/surveyAdminModel';

// MAD Calculation utilities
export type { MadResult } from './utils/madCalculation';
export {
	calcMadAndMean,
	calculateAgreementOnEvaluation,
	meetsKAnonymity,
	interpretDivergence,
	interpretAgreementOnEvaluation,
	DEMOGRAPHIC_CONSTANTS,
} from './utils/madCalculation';

// Consensus Calculation utilities
export {
	FLOOR_STD_DEV,
	BAYESIAN_PRIOR_K,
	CONFIDENCE_ALPHA,
	tCritical,
	finitePopulationFactor,
	isPopulationOversubscribed,
	calcSmoothedSEM,
	calcStandardError,
	calcAgreement,
	calcBinaryConsensus,
	calcMeanSentiment,
	DEFAULT_REMOVAL_THRESHOLD,
	DEFAULT_ADDITION_THRESHOLD,
	DEFAULT_ADDITION_MIN_EVALUATORS,
	DEFAULT_MIN_EVALUATORS,
	resolveAdditionMinEvaluators,
	meetsRemovalThreshold,
	meetsAdditionThreshold,
	DEFAULT_SAMPLING_QUALITY,
	CONFIDENCE_CALIBRATION_CONSTANT,
	calcAgreementIndex,
	calcLikeMindedness,
	calcConfidenceIndex,
} from './utils/consensusCalculation';

// What an AI text may say about how many people stand behind a result
export {
	GROUP_SIZE,
	RATING_LEVEL,
	QUESTION_GROUP_WORDING,
	SCORE_AND_STRENGTH_RULES,
	SCORE_STAYS_INTERNAL_RULE,
	STRENGTH_FROM_RATINGS_RULE,
	SMALL_GROUP_FORBIDDEN_WORDING,
	OUTPUT_LANGUAGE_RULE,
	buildGroupFacts,
	countRaters,
	describeAnswerRating,
	groupFactLines,
	groupReachRules,
	renderGroupFacts,
	renderAgreementRules,
} from './utils/groupFacts';
export type {
	GroupCoverage,
	GroupFacts,
	GroupFactsInput,
	GroupWording,
	AnswerRating,
} from './utils/groupFacts';

// Stakeholder population resolution (N for the finite-population correction)
export {
	resolveStakeholderCount,
	resolveSamplingQuality,
	stakeholderCoverage,
} from './utils/stakeholderPopulation';
export type {
	StakeholderScope,
	StakeholderSource,
	StakeholderResolution,
} from './utils/stakeholderPopulation';

// Opinion distance — Odyssey's sea and a civic event's convergence score
export {
	MIN_SHARED_STANCES,
	CONVERGENCE_MIN_SHARED_CAP,
	opinionDistance,
	routeAttitudes,
	convergenceMeans,
	convergenceScore,
} from './utils/opinionDistance';
export type {
	AttitudeMap,
	OpinionDistanceResult,
	RouteHolder,
	RouteIsland,
	ConvergenceInput,
	ConvergenceMeans,
} from './utils/opinionDistance';

// Strategic Export (AI-ready report) models
export type {
	StrategicExportRequest,
	StrategicExportResponse,
	StrategicExportMetadata,
	StrategicExportSchema,
	EvaluationAggregate,
	AggregateMember,
	DemographicSlice,
	AggregatedSuggestion,
	TopicGroup,
	DemographicAnswerCount,
	DemographicQuestionSummary,
} from './models/strategicExport/strategicExportModel';

// Topic-Grouped Results Export
export type {
	AgreementShape,
	AgreementHistogram,
	SolutionEvaluationStats,
	SynthesisProvenance,
	RegenerationStatus,
	SynthesizedSolutionEntry,
	StandaloneSolutionEntry,
	SolutionEntry,
	TopicAgreement,
	TopicBlock,
	CoalitionEntry,
	QuestionAgreement,
	ExportThresholds,
	ExportSummary,
	FilteredOutBlock,
	ResultsExportMeta,
	ResultsExport,
} from './models/results-export/ResultsExport';

export { RESULTS_EXPORT_SCHEMA_VERSION } from './models/results-export/ResultsExport';

// Sign Document Report (JSON + AI narrative) models
export type {
	DocumentReport,
	DocumentReportSchema,
	DocumentReportMetadata,
	DocumentReportFunnel,
	ParagraphReport,
	ParagraphViewStats,
	ParagraphApprovalStats,
	ParagraphEvaluationStats,
	ParagraphComments,
	ReportComment,
	DocumentSignatureStats,
	DocumentReportInsights,
	ParagraphRef,
	ReadThroughPoint,
	DropOffPoint,
	NarrativeSectionId,
	NarrativeSection,
	DocumentReportNarrative,
	DocumentReportRecord,
} from './models/documentReport/documentReportModel';

export {
	DOCUMENT_REPORT_VERSION,
	NARRATIVE_SECTION_IDS,
} from './models/documentReport/documentReportModel';

// Topic-cluster pipeline cache models
export type {
	TaxonomyCategory,
	ClusteringTaxonomyCache,
	NormalizationAction,
	ClusteringNormalizationCache,
} from './models/clustering/clusteringCacheModel';

export {
	TaxonomyCategorySchema,
	ClusteringTaxonomyCacheSchema,
	NormalizationActionSchema,
	ClusteringNormalizationCacheSchema,
} from './models/clustering/clusteringCacheModel';

// Embedding models
export type {
	StatementEmbedding,
	StatementEmbeddingDoc,
	SimilarityResult,
	EmbeddingBatchRequest,
	EmbeddingBatchResult,
	EmbeddingStatusReport,
	FindSimilarResponse,
	EmbeddingStatus,
} from './models/embedding/embeddingModel';

export {
	StatementEmbeddingSchema,
	StatementEmbeddingDocSchema,
	SimilarityResultSchema,
	EmbeddingBatchRequestSchema,
	EmbeddingBatchResultSchema,
	EmbeddingStatusReportSchema,
	FindSimilarResponseSchema,
	EmbeddingStatusSchema,
	SimilaritySearchMethodSchema,
	SimilaritySearchMethod,
	EMBEDDING_CONFIG,
	hasValidEmbedding,
	validateEmbeddingDimensions,
} from './models/embedding/embeddingModel';

// Version models
export type {
	DocumentVersion,
	VersionChange,
	ChangeSource,
	VersionGenerationSettings,
	DocumentVersioningSettings,
	DocumentFeedbackSummary,
} from './models/version/versionModel';

export {
	DocumentVersionSchema,
	VersionChangeSchema,
	ChangeSourceSchema,
	VersionGenerationSettingsSchema,
	DocumentVersioningSettingsSchema,
	DocumentFeedbackSummarySchema,
	VersionStatus,
	ChangeDecision,
	ChangeType,
	ChangeSourceType,
	RevisionStrategy,
	DEFAULT_VERSION_GENERATION_SETTINGS,
	DEFAULT_VERSIONING_SETTINGS,
	getVersionId,
	getChangeId,
	calculateImpact,
	hasSignificantImpact,
	sortChangesByImpact,
	filterSignificantChanges,
} from './models/version/versionModel';

// Evidence models
export { EvidenceType } from './models/evidence/evidenceModel';
export * from './models/researchMode/researchModeModel';
export * from './models/researchMode/researchModeTree';
export * from './models/researchMode/researchReplacement';
export * from './models/researchMode/researchFollower';
export * from './models/researchMode/researchDraft';
export * from './models/researchMode/carriedCritique';
export * from './models/researchMode/partStanding';
export * from './models/researchMode/researchFamily';

// Popper Hebbian models
export type { PopperHebbianScore } from './models/popper/popperTypes';
export { PopperHebbianScoreSchema } from './models/popper/popperTypes';

// Replacement Queue models (paragraph version control MVP)
export type {
	PendingReplacement,
	VersionControlAudit,
	VersionArchive,
	DocumentActionHistory,
} from './models/version/replacementQueueModel';

export {
	PendingReplacementSchema,
	VersionControlAuditSchema,
	VersionArchiveSchema,
	DocumentActionHistorySchema,
	ReplacementQueueStatus,
	AuditAction,
	DocumentActionType,
} from './models/version/replacementQueueModel';

// Coherence models (document coherence engine)
export type {
	IncoherenceRecord,
	ParagraphReasoningPath,
	FeedbackAddressed,
	CoherenceAnalysisResult,
} from './models/version/coherenceModel';

export {
	IncoherenceRecordSchema,
	ParagraphReasoningPathSchema,
	FeedbackAddressedSchema,
	IncoherenceType,
	IncoherenceSeverity,
	ParagraphAction,
	getCoherenceRecordId,
} from './models/version/coherenceModel';

// Engagement models
export {
	// Enums
	NotificationChannel,
	NotificationFrequency,
	NotificationTriggerType,
	SourceApp,
	CreditAction,
	HookPhase,
	ActionLevel,
	NotificationQueueStatus,
	EngagementLevel,
	LEVEL_THRESHOLDS,
	LEVEL_NAMES,

	// Schemas
	NotificationQueueItemSchema,
	CreditRuleSchema,
	CreditTransactionSchema,
	UserEngagementSchema,
	BadgeSchema,
	DigestPreferencesSchema,
	StreakDataSchema,
	BranchPreferenceSchema,
	DigestItemSchema,
	DigestContentSchema,

	// Helper points
	HelperPointsSchema,
	HELPER_POINTS_TOTAL_SCOPE,
	getHelperPointsId,

	// Pure functions
	canPerformAction,
	getRequiredLevel,
	ACTION_LEVEL_REQUIREMENTS,
	APP_DEEP_LINKS,
	buildDeepLink,
} from './models/engagement';

export type {
	NotificationQueueItem,
	RoutableQueueItem,
	LargeQuestionDigestMarker,
	CreditRule,
	CreditTransaction,
	UserEngagement,
	Badge,
	DigestPreferences,
	StreakData,
	BranchPreference,
	DigestItem,
	DigestContent,
	HelperPoints,
} from './models/engagement';

// Analytics models (admin stats)
export type { AdminStatDoc, StatsPeriodType } from './models/analytics';
export { getAdminStatDocId } from './models/analytics';
export {
	PlatformApp,
	MEASURED_APPS,
	ancestorIdsOf,
	appOfContext,
	appOfStatement,
	OPENS_ONLY_APPS,
	PLATFORM_ACTIVITY_DAYS,
} from './models/analytics';
export type {
	ActivityGroupKind,
	ActivityTotals,
	AppActivity,
	AppOpens,
	AppShare,
	ActivityStatement,
	GetPlatformActivityRequest,
	GroupActivity,
	PlatformActivity,
	PlatformActivityDays,
} from './models/analytics';

// Content moderation
export type { ModerationLog } from './models/moderation/moderationModel';
export { ModerationLogSchema, ModerationCategory } from './models/moderation/moderationModel';

// Research logging
export type { ResearchLog, ResearchCategory, ResearchConsent } from './models/researchLog';
export {
	ResearchLogSchema,
	ResearchAction,
	ResearchActionSchema,
	getResearchLogId,
	ResearchConsentSchema,
	getResearchConsentId,
	bucketLoginCount,
	normalizeScreenPath,
	RESEARCH_ACTION_CATEGORY,
	RESEARCH_ACTION_LABELS,
	RESEARCH_CATEGORY_COLORS,
	RESEARCH_GLOBAL_ACTIONS,
	getResearchCategory,
	getResearchActionLabel,
} from './models/researchLog';

// Event Control Center — activity registry (Phase 1)
export type { ActivityTypeDef, ActivityStatusSource } from './models/event/activityRegistry';
export {
	ActivityType,
	ACTIVITY_REGISTRY,
	getActivityType,
	getActivityDef,
	isActivityStatement,
} from './models/event/activityRegistry';

// Event Control Center — run state (shared with the server) and Studio process tool registry
export type { ActivityRunState, SignDocumentRunSettings } from './models/event/activityRunState';
export {
	getSignDocumentSettings,
	toDocumentRunState,
	statementRunState,
} from './models/event/activityRunState';
export type { ProcessToolDef } from './models/event/processToolRegistry';
export {
	PROCESS_TOOL_REGISTRY,
	toolOfStatement,
	acceptToolHint,
} from './models/event/processToolRegistry';

// Cross-App Statement Router — route registry (v1)
export type { RouteTargetDef, RouteMinRole } from './models/event/routeRegistry';
export { RoutePrerequisite, ROUTE_REGISTRY, getRouteTargetDef } from './models/event/routeRegistry';

// Agora classroom deliberative game
export * from './models/agora';

// Israeli Odyssey pre-election civic-voice game
export * from './models/odyssey';

// Feedback tab: what a user sends from inside an app
export * from './models/appFeedback';

export * from './models/covenant/covenant';

export * from './models/covenant/deliberation';

// Statement search — shared scorer and request/response types
export * from './models/search/searchModel';
// Question "search by meaning" (searchQuestionsByMeaning callable)
export * from './models/search/questionSearchModel';
export {
	normalizeSearchText,
	normalizeWithMap,
	editDistance,
	scoreMatch,
	rankCandidates,
} from './utils/textSearch';
export type { NormalizedText, TextMatch, RankOptions } from './utils/textSearch';
export {
	MIN_MEANINGFUL_WORDS,
	countMeaningfulWords,
	isMeaningfulSuggestion,
} from './utils/meaningfulText';
export {
	MEANINGLESS_CATEGORY,
	MEANING_CHECK_SYSTEM,
	buildMeaningCheckInput,
	parseMeaningVerdict,
} from './utils/meaningCheck';
export {
	NON_SEARCHABLE_STATEMENT_TYPES,
	statementToSearchCandidate,
	subscriptionToSearchCandidate,
	isTopLevelSearchCandidate,
	isSearchCandidate,
} from './utils/searchCandidates';
export type { SearchableStatement, SearchableSubscription } from './utils/searchCandidates';

// Read marks: what one person has read in one space
export {
	MAX_READ_MARKS,
	ReadMarkSchema,
	ReadMarksSchema,
	getReadMarksId,
	readMarksSpaceOf,
	readMarksToDrop,
} from './models/readMarks/ReadMarks';
export type { ReadMark, ReadMarks } from './models/readMarks/ReadMarks';

// Home activity feed (server-written; replaces subscription lastUpdate stamps)
export type { UserFeedItem, UserFeedThrottle } from './models/userFeed/UserFeed';
export {
	UserFeedItemSchema,
	UserFeedThrottleSchema,
	USER_FEED_ROLES,
	getUserFeedId,
	isUserFeedRole,
	isTopLevelSubscription,
} from './models/userFeed/UserFeed';

// join-class: classroom lesson model, callables contract, pure logic
export {
	CLASS_TABLES_COLLECTION,
	CLASS_PROPOSAL_MAX_LENGTH,
	CLASS_LANGUAGE_FLAGS_COLLECTION,
	CLASS_LANGUAGE_FLAGS_KEPT,
	CLASS_LANGUAGE_FLAG_TTL_DAYS,
	ClassLanguageFlagKindSchema,
	ClassLanguageFlagSchema,
	CLASS_BATCH_SIZE,
	DEFAULT_SPEAK_SECONDS,
	SPEAK_SECONDS_CHOICES,
	DEFAULT_PROPOSALS_TURNS,
	PROPOSALS_TURNS_CHOICES,
	CLASS_PROPOSAL_LIMITS,
	DEFAULT_PROPOSAL_LIMIT,
	NO_DEVICE_ID_PREFIX,
	MAX_NO_DEVICE_PER_TABLE,
	isNoDeviceId,
	DEFAULT_GATE,
	SIDE_MIN,
	SIDE_MAX,
	CAMP_A_BELOW,
	CAMP_B_ABOVE,
	SUPPORT_MIN,
	SUPPORT_MAX,
	MIN_TABLE_SIZE,
	MAX_TABLE_SIZE,
	DEFAULT_TABLE_SIZE,
	STORED_MIN_TABLE_SIZE,
	ReservedSeatSchema,
	ClassRegistrationSchema,
	TableStepSchema,
	WritingModeSchema,
	CampSchema,
	RoundPhaseSchema,
	NoDeviceMemberSchema,
	ClassTableSchema,
	ClassTableMarkerSchema,
	ClassBallotSchema,
	ClassVoteDisplaySchema,
	ClassVoteOrderSchema,
	ClassSubscriptionFieldsSchema,
	CLASS_REPLY_MAX_LENGTH,
	ClassReplyRoleSchema,
	ClassReplyMarkerSchema,
	ClassReplyStatementFieldsSchema,
	SideValueSchema,
	DecisionSupportSchema,
	classTableId,
} from './models/classroom/classroomModel';
export type {
	TableStep,
	WritingMode,
	Camp,
	RoundPhase,
	NoDeviceMember,
	ClassTable,
	ClassTableMarker,
	ClassBallot,
	ClassVoteDisplay,
	ClassVoteOrder,
	ClassReplyRole,
	ClassReplyMarker,
	ClassLanguageFlag,
	ClassLanguageFlagKind,
	ClassProposalLimit,
	ReservedSeat,
	ClassRegistration,
} from './models/classroom/classroomModel';
export {
	CLASS_SIDES_COLLECTION,
	CLASS_SIDE_PRIVATE_FIELDS,
	CLASS_FLAGS_COLLECTION,
	CLASS_FLAG_LEGACY_SIDE_WRITES,
	CLASS_SIDE_LOCKED_STEPS,
	CLASS_SIDE_LOCKS_COLLECTION,
	ClassSideSchema,
	classSideId,
	mergeClassSide,
	sidesLocked,
	sidesFrozen,
} from './models/classroom/classSideModel';
export {
	CLASS_NAME_CLAIMS_COLLECTION,
	STUDENT_NAME_MAX_LENGTH,
} from './models/classroom/classroomCallables';
export {
	CLASS_SIDE_MIN_SHOWN,
	CLASS_SIDE_MIN_SHOWN_CAMPS,
	shownSupport,
} from './models/classroom/classSupportShown';
export type {
	CampCounts,
	ShownCampSupport,
	ShownSupportBySide,
} from './models/classroom/classSupportShown';
export type {
	ClassSide,
	ClassSideLock,
	ClassSideValues,
	ClassSupportBySideRequest,
	ClassSupportBySideResponse,
} from './models/classroom/classSideModel';
export {
	classRegistrationOf,
	isRegistrationConnectable,
	seatsPerTableOf,
	reservedSeatsOf,
	presentCountOf,
	takenSeatsOf,
	isTableAlone,
} from './models/classroom/classRegistrationLogic';
export type {
	ClassRegistrationErrorReason,
	ClassConnectRegistrationRequest,
	ClassConnectRegistrationResponse,
	ClassDisconnectRegistrationRequest,
	ClassDisconnectRegistrationResponse,
	ClassCopySeatingRequest,
	ClassCopySeatingResponse,
	ClassCloseRegistrationRequest,
	ClassCloseRegistrationResponse,
	ClassArrival,
	ClassSeatByCodeRequest,
	ClassSeatByCodeResponse,
	ClassNameAnswer,
	ClassNameChoice,
	ClassArriveByNameRequest,
	ClassArriveByNameResponse,
	ClassRegistrationSupportRequest,
	ClassRegistrationSupportResponse,
	ClassSeatClaim,
	ClassSeatClaimStatus,
	ClassResolveSeatClaimRequest,
	ClassResolveSeatClaimResponse,
	ClassResolveCodeRequest,
	ClassResolveCodeResponse,
} from './models/classroom/classRegistrationCallables';
export {
	CLASS_SEAT_CLAIMS_COLLECTION,
	CLASS_WALK_INS_MAX,
	classSeatClaimId,
} from './models/classroom/classRegistrationCallables';
export {
	campOf,
	supportBySide,
	decideBallot,
	lessonStatusOf,
	isLessonRemovable,
	planLessonStatus,
	notAskedUids,
	speakerTimeOver,
	everyoneSpoke,
	everyoneWrote,
	wroteAlready,
	tableDone,
	floorOpen,
	othersAnswered,
	askerMayAnswer,
	choosing,
	allowOwnQuestionsOf,
	lessonLookOf,
	tableSizeOf,
	noQuestionsLeft,
	speakSecondsOf,
	proposalsTurnsOf,
	proposalLimitOf,
	mayAddProposal,
	noDeviceCountOf,
	studentCountOf,
	proposalsTurnOf,
	proposalsMaxTurns,
	proposalsTurnOver,
	proposalsDone,
	spokeThisTurn,
} from './models/classroom/classroomLogic';
export type { LessonSettingsHolder } from './models/classroom/classroomLogic';
export {
	CLASS_PLANS_COLLECTION,
	CLASS_GAMES_SUBCOLLECTION,
	CLASS_HOME_PREFIX,
	TEACHER_HOME_PREFIX,
	CLASS_HOME_KIND,
	CLASS_PLAN_TITLE_MAX_LENGTH,
	CLASS_NAME_MAX_LENGTH,
	LESSON_NAME_MAX_LENGTH,
	cleanLessonName,
	CLASS_GAME_MAX_QUESTIONS,
	CLASS_GAME_MAX_PARAGRAPHS,
	CLASS_GAME_MAX_VIDEOS,
	CLASS_GAME_MAX_STEPS,
	CLASS_GAME_MAX_TEXT_LENGTH,
	ClassGameStepSchema,
	ClassPlanSchema,
	CLASS_PLAN_COVERS_PER_DAY,
	ClassGameSchema,
	ClassGameSnapshotSchema,
	ClassGameQuestionSchema,
	ClassGameParagraphSchema,
	ClassGameSettingsSchema,
	classHomeIdOf,
	teacherHomeIdOf,
	isHomeId,
	isClassHome,
	isClassLesson,
	cleanClassName,
	cleanExtraTitle,
	composeLessonName,
	lessonNameBase,
	LESSON_EXTRA_TITLE_MAX_LENGTH,
	COMPOSED_LESSON_NAME_MAX_LENGTH,
	LESSON_NAME_SEPARATOR,
} from './models/classroom/classPlanModel';
export type {
	ClassPlan,
	ClassGame,
	ClassGameSnapshot,
	ClassGameQuestion,
	ClassGameParagraph,
	ClassGameStep,
	ClassLessonLink,
	ClassHomeLink,
	ClassHomeKind,
} from './models/classroom/classPlanModel';
export {
	LESSON_STEPS,
	NEEDS_LESSON_STEPS,
	flattenLines,
	compareByManualOrder,
	isPlanQuestion,
	isIntroParagraph,
	snapshotFromLesson,
	checkSnapshot,
	lessonFromSnapshot,
} from './models/classroom/classGameSnapshot';
export type {
	SnapshotProblem,
	LessonFromSnapshotInput,
	LessonStatements,
} from './models/classroom/classGameSnapshot';
// join-class needs game: plan, clock, seating, dealing, scoring (pure; see models/classroom/needs)
export * from './models/classroom/needs';
export {
	MOVE_ON_PRESSES,
	MOVE_ON_SMALL_TABLE,
	moveOnNeeded,
	moveOnPressers,
	moveOnReached,
} from './models/classroom/moveOnLogic';
export type {
	SupportSubscription,
	CampSupport,
	SupportVerdict,
	SupportBySide,
	LessonStatusChange,
} from './models/classroom/classroomLogic';
export type {
	ClassAssignTablesRequest,
	ClassAssignTablesResponse,
	ClassMoveStudentRequest,
	ClassMoveStudentResponse,
	ClassAddNoDeviceRequest,
	ClassAddNoDeviceResponse,
	ClassRequestRenameRequest,
	ClassRequestRenameResponse,
	ClassSaveNameRequest,
	ClassSaveNameResponse,
	ClassTableAction,
	ClassTableStepRequest,
	ClassTableStepResponse,
	ClassAllTablesToRequest,
	ClassAllTablesToResponse,
	ClassFreezeBallotRequest,
	ClassFreezeBallotResponse,
	ClassCloseBallotRequest,
	ClassCloseBallotResponse,
	ClassPauseBallotRequest,
	ClassPauseBallotResponse,
	ClassEnterTableTalkRequest,
	ClassEnterTableTalkResponse,
	ClassResetTurnsRequest,
	ClassResetTurnsResponse,
	ClassResetVoteRequest,
	ClassResetVoteResponse,
	ClassSetItemHiddenRequest,
	ClassSetItemHiddenResponse,
	ClassPostReplyRequest,
	ClassPostReplyResponse,
	ClassPostProposalRequest,
	ClassCastVoteForRequest,
	ClassCastVoteForResponse,
	ClassPostProposalResponse,
	ClassEditProposalRequest,
	ClassEditProposalResponse,
	ClassCloneLessonRequest,
	ClassStartLessonRequest,
	ClassStartLessonResponse,
	ClassSnapshotGameRequest,
	ClassSnapshotGameResponse,
	ClassCloneLessonResponse,
	ClassSetLessonStatusRequest,
	ClassSetLessonStatusResponse,
	ClassSetLessonRemovedRequest,
	ClassSetLessonRemovedResponse,
	ClassPlanCoverAction,
	ClassPlanCoverRequest,
	ClassPlanCoverResponse,
	ClassLibraryGame,
	ClassLibraryPlan,
	ClassPlanLibraryResponse,
	ClassDeleteRemovedRequest,
	ClassDeleteRemovedResponse,
	ClassDeleteRefusal,
	LessonStatusAction,
} from './models/classroom/classroomCallables';
export { CLASS_DELETE_REFUSALS } from './models/classroom/classroomCallables';

// Tables (שולחנות): shared table-assignment model and callables contract
export {
	TABLE_ASSIGNMENT_MIN_KNOWN_POSITIONS,
	TableAssignmentClosenessSchema,
	tableAssignmentCloseness,
} from './models/tableAssignment/tableAssignmentCloseness';
export type { TableAssignmentCloseness } from './models/tableAssignment/tableAssignmentCloseness';
export {
	TABLE_ASSIGNMENT_TABLE_SIZE_DEFAULT,
	TABLE_ASSIGNMENT_BALANCE_TOLERANCE_DEFAULT,
	TABLE_ASSIGNMENT_MAX_PREFERENCES,
	TABLE_ASSIGNMENT_TABLE_SIZE_MIN,
	TABLE_ASSIGNMENT_TABLE_SIZE_STORED_MIN,
	TABLE_ASSIGNMENT_MAX_TABLES_PER_TOPIC,
	TABLE_ASSIGNMENT_TABLE_SIZE_MAX,
	TABLE_ASSIGNMENT_TITLE_MAX_LENGTH,
	TABLE_ASSIGNMENT_DESCRIPTION_MAX_LENGTH,
	TABLE_ASSIGNMENT_FULL_NAME_MAX_LENGTH,
	TABLE_ASSIGNMENT_EVENT_PLACE_MAX_LENGTH,
	TABLE_ASSIGNMENT_EXPLANATION_CONTENT_MAX_LENGTH,
	TABLE_ASSIGNMENT_EXPLANATION_IMAGE_MAX_BYTES,
	TABLE_ASSIGNMENT_EXPLANATION_STORAGE_PREFIX,
	TableAssignmentExplanationPageSchema,
	TABLE_ASSIGNMENT_EVENT_DATE_PATTERN,
	TABLE_ASSIGNMENT_EVENT_TIME_PATTERN,
	TableAssignmentEventSchema,
	TableAssignmentStatusSchema,
	TableAssignmentModeSchema,
	TableAssignmentPositionQuestionSchema,
	TableAssignmentSettingsSchema,
	TableAssignmentSchema,
	TableAssignmentTopicSchema,
	TableAssignmentPreferencesSchema,
	TableAssignmentParticipantSchema,
	TableAssignmentRosterEntrySchema,
	TableAssignmentCounterSchema,
	TableAssignmentRunStatusSchema,
	TableAssignmentTableStatsSchema,
	TableAssignmentRunTableSchema,
	TableAssignmentMetricsSchema,
	TableAssignmentRunSchema,
	tableAssignmentParticipantId,
	tableAssignmentNameKey,
	TABLE_ASSIGNMENT_STRICTNESS,
	TABLE_ASSIGNMENT_POSITION_STOPS,
	TABLE_ASSIGNMENT_TOPIC_COUNTS,
	TABLE_ASSIGNMENT_TOPIC_COUNT_DEFAULT,
	tableAssignmentTopicCountOf,
	isTableAssignmentSplitByTopic,
	tableAssignmentTableSizes,
	tableAssignmentLeadOf,
	tableAssignmentHasArrival,
	isTableAssignmentArrivalOpen,
	tableAssignmentSeatingPool,
} from './models/tableAssignment/tableAssignmentModel';
export type {
	TableAssignmentStatus,
	TableAssignmentMode,
	TableAssignmentPositionQuestion,
	TableAssignmentEvent,
	TableAssignmentExplanationPage,
	TableAssignmentSettings,
	TableAssignment,
	TableAssignmentTopic,
	TableAssignmentParticipant,
	TableAssignmentRosterEntry,
	TableAssignmentCounter,
	TableAssignmentRunStatus,
	TableAssignmentTableStats,
	TableAssignmentRunTable,
	TableAssignmentMetrics,
	TableAssignmentRun,
	TableAssignmentTopicCount,
	TableLeadCandidate,
} from './models/tableAssignment/tableAssignmentModel';
export type {
	TablesCreateSessionRequest,
	TablesCreateSessionResponse,
	TablesTopicInput,
	TablesSaveTopicsRequest,
	TablesSaveTopicsResponse,
	TablesSaveSettingsRequest,
	TablesSaveSettingsResponse,
	TablesSetStatusRequest,
	TablesSetStatusResponse,
	TablesNameMatch,
	TablesRegisterRequest,
	TablesRegisterResponse,
	TablesCancelRegistrationRequest,
	TablesCancelRegistrationResponse,
	TablesRemoveParticipantRequest,
	TablesRemoveParticipantResponse,
	TablesRemoveParticipantsRequest,
	TablesRemoveParticipantsFailure,
	TablesRemoveParticipantsResponse,
	TablesOpenArrivalRequest,
	TablesOpenArrivalResponse,
	TablesArriveRequest,
	TablesArriveResponse,
	TablesMarkArrivalRequest,
	TablesMarkArrivalResponse,
	TablesMarkLeadRequest,
	TablesMarkLeadResponse,
	TablesFixDetailsTopic,
	TablesFixDetailsRequest,
	TablesFixDetailsResponse,
	TablesSavePreferencesRequest,
	TablesSavePreferencesResponse,
	TablesJoinTableRequest,
	TablesJoinTableResponse,
	TablesComputePreviewRequest,
	TablesComputePreviewResponse,
	TablesPublishRunRequest,
	TablesPublishRunResponse,
	TablesDeleteSessionRequest,
	TablesDeleteSessionResponse,
	TablesSeatLinkRequest,
	TablesSeatLinkResponse,
	TablesChoicesRequest,
	TablesChoicesResponse,
	TablesChoicesCounts,
	TablesChoicesWithheld,
	TablesTopicDemand,
} from './models/tableAssignment/tableAssignmentCallables';
export { TABLE_ASSIGNMENT_REMOVE_BATCH_MAX } from './models/tableAssignment/tableAssignmentCallables';

// Theme rebuild ("Re-theme with AI") callable contract
export type {
	ThemeRebuildMode,
	ThemeRebuildRequest,
	ThemeRebuildPreviewTheme,
	ThemeRebuildPreviewResponse,
	ThemeRebuildApplyResponse,
	ThemeRebuildResponse,
	ThemeRebuildFailureReason,
} from './models/themeRebuild/themeRebuildCallables';
export { THEME_SOURCE_LLM_REBUILD } from './models/themeRebuild/themeRebuildCallables';

// Statement data export (shared by the main app and the fullExport callable)
export { isDerivedStatement, resolveDerivedPipeline } from './utils/derivedStatement';
export type { DerivedPipeline } from './utils/derivedStatement';

// Adaptive answer sampling (shared by MC and the main app's getAnswerBatch)
export {
	calculateAdjustedPriority,
	calculatePriority,
	calculateStatsFromAggregates,
	calculateUCBPriority,
	DEFAULT_SAMPLING_CONFIG,
	gaussianThompsonSample,
	getProposalStats,
	getSamplingDiagnostics,
	isStable,
	thompsonSample,
} from './utils/sampling/sampling';
export type { ProposalStats, SamplingConfig } from './utils/sampling/sampling';
export { createSampler, ProposalSampler } from './utils/sampling/proposalSampler';
export type {
	BatchResult,
	BatchStats,
	DiversityOptions,
	SamplerLogger,
	ScoredProposal,
} from './utils/sampling/proposalSampler';
export {
	buildClusterMembershipMap,
	deriveSeenClusters,
	getClusterKey,
	selectDiverseBatch,
} from './utils/sampling/diverseBatch';
export {
	buildSynthMembershipMap,
	expandEvaluatedIds,
	isSynthesisCluster,
} from './utils/sampling/synthesisMembership';
export { combinedAnswerByOriginal, foldVotes, resolveVotedAnswer } from './utils/combinedAnswers';
export { ANSWER_BATCH, isAnswerBatchQuestion } from './utils/sampling/answerBatch';
export type { GetAnswerBatchRequest, GetAnswerBatchResponse } from './utils/sampling/answerBatch';
export {
	computeOtherIdeas,
	isTheme,
	OTHER_IDEAS_EXPORT_ID,
	OTHER_IDEAS_ID,
} from './utils/otherIdeas';
export type { IdeaNode, OtherIdeasResult } from './utils/otherIdeas';
export {
	PROPERTY_DOCUMENTATION,
	anonymizeSimpleStatement,
	extractExportableData,
	toExportRows,
} from './utils/exportFormat';
export type {
	AnonymizedSimpleStatement,
	ExportableStatementData,
	ExportData,
	ExportMetadata,
	PropertyDoc,
	PropertyDocumentation,
	ExportFormat,
	FullExportMeta,
	FullExportRequest,
	FullExportResponse,
} from './utils/exportFormat';

export {
	OPEN_ACCESS_SCOPE,
	QUARANTINED_ACCESS_SCOPE,
	isQuarantinedScope,
	isAnswerTypeLevel,
	isOpenAccessValue,
	ownAccessSetting,
	resolveAccessScope,
	newStatementAccessScope,
	stampAccessScope,
	inheritedAccessScope,
	readScopesOf,
	readScopesOfRoot,
} from './models/statement/accessScope';
export type { AccessScopeLevel, AccessScopeParent } from './models/statement/accessScope';
export { isContainer } from './models/statement/container';
export type { ContainerFields } from './models/statement/container';
export { childTopParentId } from './models/statement/treeFields';
export type { TreeParent } from './models/statement/treeFields';

// Join cascade delete callable contract (fn_joinDeleteStatementTree)
export {
	JOIN_DELETE_STATEMENT_ID_MAX_LENGTH,
	JOIN_DELETE_STATEMENT_ID_PATTERN,
	JoinDeleteStatementTreeRequestSchema,
} from './models/statement/joinDeleteStatementTree';
export type {
	JoinDeleteStatementTreeRequest,
	JoinDeleteStatementTreeResponse,
} from './models/statement/joinDeleteStatementTree';
