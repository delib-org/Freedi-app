/**
 * Privacy-Preserving Export Types (server-side).
 *
 * Mirrors the client's `src/types/privacyExport.ts` so the JSON payload
 * returned by the `privacyExport` Cloud Function matches the shape the client
 * already consumes. Kept self-contained (no client imports) so it can live in
 * the functions build.
 */

export type ExportDemographicQuestionType = 'radio' | 'checkbox' | 'text';
export type ExportDemographicScope = 'group' | 'statement';
export type DerivedPipeline = 'topic-cluster' | 'synthesis' | 'unknown-cluster';

export interface ExportDemographicQuestion {
	questionId: string;
	questionText: string;
	questionType: ExportDemographicQuestionType;
	options: string[];
	scope: ExportDemographicScope;
}

export interface DemographicResponseOption {
	optionValue: string;
	respondentCount: number;
	percentage: number;
}

export interface DemographicResponseStats {
	questionId: string;
	questionText: string;
	responses: DemographicResponseOption[];
	totalRespondents: number;
}

export interface AnonymizedEvaluation {
	statementId: string;
	statementText: string;
	evaluationValue: number;
}

/** 'direct' = votes on this option only; 'direct+merged' adds the merged* fields. */
export type OptionStatsMethod = 'direct' | 'direct+merged';

/**
 * One vote per user across a derived option and its member options, as the
 * app shows it. Flat (not nested) so CSV flattening stays one column each.
 */
export interface MergedOptionStats {
	mergedTotalEvaluators: number;
	mergedAverageEvaluation: number;
	mergedProCount: number;
	mergedConCount: number;
	mergedNeutralCount: number;
	mergedSumEvaluations: number;
	mergedAgreement: number;
	mergedAgreementIndex: number;
	mergedStandardDeviation?: number;
}

export interface OptionEvaluationSummary extends Partial<MergedOptionStats> {
	statementId: string;
	statementText: string;
	/** The question this option answers. */
	parentId: string;
	createdAt: number;
	/** Consensus score C_p as stored and shown in the app; same value as the full export. */
	consensus: number;
	/** The figures shown in the app: merged for a cluster, direct otherwise. */
	numberOfEvaluators: number;
	numberOfProEvaluators: number;
	numberOfConEvaluators: number;
	/** Population standard deviation of those evaluations; absent without votes. */
	standardDeviation?: number;
	/** When the direct votes on this option were cast. */
	activity: ActivityOverTime;
	totalEvaluators: number;
	averageEvaluation: number;
	proCount: number;
	conCount: number;
	neutralCount: number;
	sumEvaluations: number;
	/** Consensus score of the direct votes (finite-population corrected when N is known). */
	agreement: number;
	/** Agreement index of the direct votes, in [0, 1]. */
	agreementIndex: number;
	/** True when the option is hidden in the app. Hidden options are still exported. */
	hide: boolean;
	isDerived: boolean;
	isCluster?: boolean;
	derivedByPipeline?: DerivedPipeline;
	integratedOptions?: string[];
	statsMethod: OptionStatsMethod;
}

export interface DemographicEvaluationStats {
	averageEvaluation: number;
	proCount: number;
	conCount: number;
	neutralCount: number;
	sumEvaluations: number;
}

export interface DemographicBreakdown {
	questionId: string;
	questionText: string;
	optionValue: string;
	evaluatorCount: number;
	meetsKAnonymity: boolean;
	stats?: DemographicEvaluationStats;
	privacyNote?: string;
}

export interface OptionWithDemographics {
	/** Without `activity`, which is already in `optionEvaluations`. */
	option: Omit<OptionEvaluationSummary, 'activity'>;
	demographicBreakdowns: DemographicBreakdown[];
}

export interface ParticipationSummary {
	enteredCount: number | null;
	suggestedCount: number;
	evaluatedCount: number;
	totalParticipants: number;
}

/** Evaluations first cast in [from, to), by at least k different people. ISO times, UTC. */
export interface EvaluationPeriod {
	from: string;
	to: string;
	evaluations: number;
}

/** Participant suggestions created in the hour that starts at `hour` (ISO, UTC). */
export interface SuggestionHour {
	hour: string;
	suggestions: number;
}

/** Totals on each side of the one moment the admin asked about. */
export interface ActivitySplit {
	/** ISO, UTC. "After" includes this exact moment. */
	at: string;
	evaluationsBefore: number;
	evaluationsAfter: number;
	suggestionsBefore?: number;
	suggestionsAfter?: number;
}

/** When activity came in: counts only, never a time per evaluation. */
export interface ActivityOverTime {
	totalEvaluations: number;
	evaluationPeriods: EvaluationPeriod[];
	/** True when there are evaluations but too few people to show any period. */
	periodsWithheld: boolean;
	suggestionsByHour?: SuggestionHour[];
	/** Old suggestions with no creation time: in no hour and on no side of the split. */
	suggestionsWithoutTime?: number;
	split?: ActivitySplit;
}

/** One question of the exported tree: the exported question itself or a sub-question. */
export interface QuestionSummary {
	statementId: string;
	parentId: string;
	/** 0 for the exported question, 1 for its sub-questions, and so on. */
	depth: number;
	statementText: string;
	createdAt: number;
	hide: boolean;
	/** Options directly under this question. */
	optionCount: number;
	/** Participation in this question alone, not in its sub-questions. */
	participation: ParticipationSummary;
	/** N used for this question's agreement values, when one is set. */
	stakeholderCount?: number;
	activity: ActivityOverTime;
}

export interface ExportParentStatement {
	statementId: string;
	statementText: string;
	description?: string;
}

export interface PrivacyExportMetadata {
	exportedAt: string;
	exportFormat: 'json' | 'csv';
	appVersion: string;
	totalRecords: number;
	kAnonymityThreshold: number;
	suppressedGroupCount: number;
	totalEvaluators: number;
	totalDemographicRespondents: number;
	/** Questions covered: the exported one and all its sub-questions, at any depth. */
	questionCount: number;
	/** Hidden questions and options are exported, flagged with hide: true. */
	includesHidden: boolean;
	/** Memberless themes (pipeline leftovers) left out of the export. */
	skippedEmptyThemes: number;
	/** N, the question's stakeholder count, when one is set. */
	stakeholderCount?: number;
	/** True when agreement values use the finite-population correction (N is set). */
	fpcApplied: boolean;
}

export interface PrivacyPreservingExportData {
	metadata: PrivacyExportMetadata;
	parentStatement: ExportParentStatement;
	/** Distinct people across the question and all its sub-questions. */
	participation: ParticipationSummary;
	/** Evaluations and suggestions over time, across all levels. */
	activity: ActivityOverTime;
	/** The question and each sub-question, with its own participation. */
	questions: QuestionSummary[];
	demographicQuestions: ExportDemographicQuestion[];
	demographicStats: DemographicResponseStats[];
	optionEvaluations: OptionEvaluationSummary[];
	demographicBreakdowns: OptionWithDemographics[];
	/** In random order: no per-person sequence of votes survives. */
	anonymizedEvaluations?: AnonymizedEvaluation[];
	privacyNotice: string;
	/** How the per-option stats were computed (direct vs merged). */
	statsNotes: string;
}
