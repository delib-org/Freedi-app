/**
 * @freedi/shared-utils
 *
 * Shared utilities for all Freedi applications.
 * Provides error handling, structured logging, and common constants.
 */

// Error types
export { countAppOpen } from './countAppOpen';
export type { CountedApp } from './countAppOpen';
export {
	AppError,
	AuthenticationError,
	AuthorizationError,
	DatabaseError,
	NetworkError,
	ValidationError,
} from './errorTypes';

// Error handling functions
export {
	getErrorMessage,
	getUserFriendlyErrorMessage,
	isRecoverableError,
	logError,
	withErrorHandling,
	withErrorHandlingSync,
	withRetry,
} from './errorHandling';

// Re-export the ErrorContext and RetryOptions types
export type { ErrorContext, RetryOptions } from './errorHandling';

// Sentry beforeSend filters (SDK-agnostic — see sentryFilters.ts)
export {
	isFirestoreInternalCrash,
	isBlockedServiceWorkerCrash,
	isThirdPartyScriptCrash,
	isTransientAuthNetworkError,
} from './sentryFilters';
export type {
	FirestoreCrashOptions,
	SentryLikeEvent,
	SentryLikeException,
	SentryLikeFrame,
	SentryLikeStacktrace,
} from './sentryFilters';

// Local-development guard — keeps a laptop out of the production Sentry
export { isLocalRuntime } from './isLocalRuntime';

// Sentry init options (SDK-agnostic — each app passes these to its own Sentry)
export { buildSentryOptions, isUsableDsn, CONNECTIVITY_IGNORE } from './sentryOptions';
export type { BuildSentryOptionsArgs, FreediApp, SentryOptionsLike } from './sentryOptions';

// Logger
export { logger, setErrorReporter, setInfoReporter } from './logger';
export type { ErrorReporterFn, InfoReporterFn, LogContext } from './logger';

// Shared constants
export { CACHE, ERROR_MESSAGES, FIREBASE, RETRY, TIME, VALIDATION } from './constants';

// Paragraph CRUD (canonical child-statement model — SDK-agnostic)
export type { ParagraphBatch, ParagraphStore, ParagraphDeps } from './paragraphs';
export {
	sortParagraphChildren,
	addParagraphChild,
	updateParagraphChild,
	deleteParagraphChild,
	moveParagraphChild,
	reorderParagraphChildren,
	replaceAllParagraphChildren,
	getParagraphChildren,
	listenParagraphChildren,
} from './paragraphs';
export type {
	AddParagraphChildArgs,
	UpdateParagraphChildArgs,
	ReplaceParagraphLine,
} from './paragraphs';

// YouTube links: parsing, embed URLs and the scene list helpers
export {
	addYoutubeVideo,
	MAX_YOUTUBE_VIDEOS_PER_SCENE,
	moveYoutubeVideo,
	parseStartTime,
	parseYoutubeUrl,
	pickShownVideo,
	removeYoutubeVideo,
	youtubeEmbedUrl,
	youtubeThumbnailUrl,
} from './youtube';
export type { EmbedOptions, YoutubeParseFailure, YoutubeParseResult } from './youtube';

// The three ways the apps rank one question's answers (Freedi, Mass Consensus, Join)
export {
	MC_RESULTS_LIMIT,
	MIN_RATERS,
	RESULTS_LENSES,
	agreementScore,
	areResultsHiddenFromParticipants,
	bandOf,
	defaultLensOf,
	isResultsLens,
	lensesAgree,
	rankForLens,
	ratedCountOf,
	readingOf,
	toDisplayScore,
} from './resultsLenses';
export type {
	AgreementBand,
	LensInput,
	LensNote,
	LensRanking,
	QuestionReading,
	RankedAnswer,
	ResultsLens,
} from './resultsLenses';

// Export file builders (JSON/CSV + download), one copy for Main and Studio
export {
	PROPERTY_DOCUMENTATION,
	buildExportFile,
	createCSVExportFromRows,
	createJSONExportFromRows,
	downloadFile,
	flattenObject,
} from './exportFile';
export type { ExportRows } from './exportFile';
