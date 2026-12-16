/**
 * Common Constants
 *
 * Centralized constants to replace magic numbers throughout the codebase.
 */

/**
 * Time constants (in milliseconds)
 */
export const TIME = {
	SECOND: 1000,
	MINUTE: 60 * 1000,
	HOUR: 60 * 60 * 1000,
	DAY: 24 * 60 * 60 * 1000,
	WEEK: 7 * 24 * 60 * 60 * 1000,
	MONTH: 30 * 24 * 60 * 60 * 1000,
} as const;

/**
 * Firebase constants
 */
export const FIREBASE = {
	BATCH_SIZE: 500,
	MAX_TRANSACTION_RETRIES: 3,
	QUERY_LIMIT_DEFAULT: 50,
	QUERY_LIMIT_MAX: 100,
	FIRST_LOAD_LIMIT: 10,
	/** Most values one `in` filter may hold. */
	IN_QUERY_LIMIT: 30,
} as const;

/**
 * Retry configuration
 */
export const RETRY = {
	MAX_ATTEMPTS: 4,
	INITIAL_DELAY_MS: 2000,
	MAX_DELAY_MS: 16000,
	EXPONENTIAL_BASE: 2,
} as const;

/**
 * Notification constants
 */
export const NOTIFICATION = {
	TOKEN_REFRESH_INTERVAL: 30 * TIME.DAY,
	TOKEN_CHECK_INTERVAL: 24 * TIME.HOUR,
	SERVICE_WORKER_TIMEOUT: 10 * TIME.SECOND,
	CHECK_INTERVAL: 500,
	/** Highest number any unread badge shows; more than this reads "99+". */
	UNREAD_DISPLAY_MAX: 99,
	/** One more than UNREAD_DISPLAY_MAX: enough to know the badge is at "99+". */
	UNREAD_LISTENER_LIMIT: 100,
	/** Client batches stay under Firestore's limit of 500 writes. */
	MARK_READ_BATCH_SIZE: 450,
	/** How long a message must stay on screen before it counts as read. */
	READ_RECEIPT_DELAY_MS: 2 * TIME.SECOND,
} as const;

/**
 * Photo upload limits (main app). STORAGE_LIMIT_BYTES mirrors isSmallImage()
 * in storage.rules, which rejects anything at or above 5 MB.
 */
export const IMAGE_UPLOAD = {
	MAX_DIMENSION_PX: 1600,
	TARGET_SIZE_KB: 200,
	STORAGE_LIMIT_BYTES: 5 * 1024 * 1024,
	BYTES_PER_KB: 1024,
	INITIAL_QUALITY: 0.8,
	MIN_QUALITY: 0.1,
	QUALITY_STEP: 0.1,
	DIMENSION_SHRINK_FACTOR: 0.9,
	MAX_TRIES: 10,
	PREVIEW_REVOKE_DELAY_MS: 1000,
} as const;

/**
 * UI constants
 */
export const UI = {
	DEBOUNCE_DELAY: 300,
	THROTTLE_DELAY: 1000,
	ANIMATION_DURATION: 200,
	// Collapse molecule: mirrors --motion-base (180 ms) in the tokens; the buffer
	// is how long we wait past it before ending a move that never fired transitionend.
	COLLAPSE_DURATION_MS: 180,
	COLLAPSE_FALLBACK_BUFFER_MS: 100,
	MODAL_Z_INDEX: 1000,
	// Floating profile card: gap from its avatar, minimum gap from the screen
	// edge, and how far the arrow stays from the card's corners.
	POPOVER_ANCHOR_GAP: 8,
	POPOVER_VIEWPORT_MARGIN: 8,
	POPOVER_ARROW_INSET: 16,
	TOOLTIP_DELAY: 500,
	// Minimum gap between two animated list reorders. Live evaluation updates
	// can reshuffle a consensus ranking many times a second; coalescing them
	// keeps the FLIP glide followable and stops the measure-storm that used to
	// freeze mobile during active deliberation.
	REORDER_THROTTLE_DELAY: 1200,
	// Minimum gap between two "mark discussion as read" writes while a
	// discussion stays open. Each write to a subscription doc also fires
	// three Cloud Functions triggers.
	READ_MARK_THROTTLE_MS: 30 * 1000,
	// Most subscription docs one discussion tree fetch brings in for unread numbers.
	UNREAD_TREE_SUBSCRIPTIONS_PAGE: 100,
	// Pages one tree fetch may read (page x pages = hard cap, then it is logged).
	UNREAD_TREE_SUBSCRIPTIONS_MAX_PAGES: 10,
	// A mark-as-read that found no subscription doc yet is retried this often, this many times.
	READ_MARK_RETRY_MS: 3 * 1000,
	READ_MARK_MAX_RETRIES: 5,
	// How long a toast carrying Undo stays (UX main-people-settings §4.8);
	// paused while hovered or focused.
	UNDO_TOAST_DURATION: 6 * TIME.SECOND,
	// How long the short "Undone" confirmation stays.
	UNDONE_TOAST_DURATION: 2 * TIME.SECOND,
	// How long the ring stays on an answer opened from `?focusId=`.
	FOCUSED_ANSWER_RING_DURATION: 6 * TIME.SECOND,
	// New ratings needed before "you've rated all the answers" may be said again.
	RATED_ALL_REPEAT_MIN_RATINGS: 3,
	// People › Members: rows shown first, and how many "Show more" adds (UX §4.4).
	MEMBERS_INITIAL_COUNT: 10,
	MEMBERS_LOAD_MORE_COUNT: 20,
} as const;

/**
 * Phrasing help: a participant asks AI for a clearer wording of their answer.
 */
export const PHRASING_HELP = {
	// How long a phone waits for a proposal before the request is given up.
	REQUEST_TIMEOUT_MS: 20 * TIME.SECOND,
	// Failures in a row after which the help is shown as unavailable for this sheet.
	MAX_FAILURES_IN_A_ROW: 2,
} as const;

/**
 * Validation constants
 */
export const VALIDATION = {
	MIN_STATEMENT_LENGTH: 2,
	MIN_TITLE_LENGTH: 3,
	MAX_STATEMENT_LENGTH: 1000,
	MAX_DESCRIPTION_LENGTH: 5000,
	MIN_PASSWORD_LENGTH: 8,
} as const;

/**
 * Joining/Room constants
 */
export const JOINING = {
	DEFAULT_MIN_MEMBERS: 3,
	DEFAULT_MAX_MEMBERS: 10,
	MIN_ROOM_SIZE: 2,
	/** Room size People > Joining answers & rooms starts with (a deliberation-sized group). */
	DEFAULT_ROOM_SIZE: 7,
} as const;

/**
 * Cache constants
 */
/**
 * Group progress shown to participants.
 * MIN_PUBLIC_COUNT equals DEFAULT_K_ANONYMITY in functions/src/fn_strategicExport.ts.
 */
export const PARTICIPATION = {
	MIN_PUBLIC_COUNT: 5,
	PROGRESS_REFRESH_MS: TIME.MINUTE,
	PROGRESS_MIN_RETRY_MS: TIME.SECOND,
} as const;

/**
 * Who-is-here avatars. Every arrival is delivered to everyone present, so the
 * cost grows with the square of the crowd: at LARGE_QUESTION_PEOPLE the
 * feature is off, and no listener ever holds more than MAX_LISTENED_PEOPLE.
 */
export const PRESENCE = {
	LARGE_QUESTION_PEOPLE: 100,
	MAX_LISTENED_PEOPLE: 100,
	STALE_AFTER_MS: TIME.MINUTE,
} as const;

export const CACHE = {
	DEFAULT_TTL: 5 * TIME.MINUTE,
	LONG_TTL: 1 * TIME.HOUR,
	SHORT_TTL: 1 * TIME.MINUTE,
} as const;

/**
 * Error messages
 */
export const ERROR_MESSAGES = {
	GENERIC: 'An unexpected error occurred. Please try again.',
	NETWORK: 'Network error. Please check your connection and try again.',
	AUTHENTICATION: 'Please sign in to continue.',
	AUTHORIZATION: 'You do not have permission to perform this action.',
	VALIDATION: 'Please check your input and try again.',
	NOT_FOUND: 'The requested resource was not found.',
	TIMEOUT: 'The operation timed out. Please try again.',
} as const;

/**
 * Success messages
 */
export const SUCCESS_MESSAGES = {
	STATEMENT_CREATED: 'Statement created successfully',
	STATEMENT_UPDATED: 'Statement updated successfully',
	STATEMENT_DELETED: 'Statement deleted successfully',
	EVALUATION_SAVED: 'Evaluation saved successfully',
	SETTINGS_SAVED: 'Settings saved successfully',
} as const;

/**
 * Local storage keys
 */
export const STORAGE_KEYS = {
	USER_PREFERENCES: 'userPreferences',
	THEME: 'theme',
	LANGUAGE: 'language',
	AUTH_TOKEN: 'authToken',
	LAST_VISITED: 'lastVisited',
	PWA_USER_RESPONDED: 'pwa-user-responded',
	PWA_INSTALL_TRIGGER_DATA: 'pwa-install-trigger-data',
	PWA_INSTALL_SOFT_PROMPT_DISMISSED_AT: 'pwa-install-soft-prompt-dismissed-at',
	NOTIFICATION_SOFT_PROMPT_DISMISSED_AT: 'notification-soft-prompt-dismissed-at',
	SHOW_HIDDEN_CARDS: 'freedi_showHiddenCards',
	MAP_DETAIL_LEVEL: 'freedi_map_detail_level',
	SIDEBAR_WIDTH: 'freedi_sidebar_width',
	/** Text size (rem) chosen in the cluster board's note focus box. */
	MAP_NOTE_FONT_REM: 'freedi_map_note_font_rem',
	/** Prefix of the per-user key holding the id of the last credit toasted on Home. */
	LAST_TOASTED_CREDIT: 'freedi_last_toasted_credit',
} as const;

/**
 * Route paths
 */
export const ROUTES = {
	HOME: '/',
	LOGIN: '/login-first',
	STATEMENT: '/statement',
	MY_SUGGESTIONS: '/my-suggestions',
	PROFILE: '/my',
	MASS_CONSENSUS: '/mass-consensus',
} as const;

/**
 * Chat constants
 */
export const CHAT = {
	INITIAL_MESSAGES_LIMIT: 30,
	LOAD_MORE_BATCH_SIZE: 30,
} as const;

/**
 * Home screen constants
 */
export const HOME = {
	/** Subscriptions loaded by the home listeners on first paint */
	INITIAL_SUBSCRIPTIONS_LIMIT: 30,
	/** Older subscriptions fetched per scroll-to-bottom batch */
	LOAD_MORE_BATCH_SIZE: 30,
} as const;

/**
 * Redux state management constants
 */
export const REDUX = {
	/**
	 * Maximum statements to keep in Redux store before pruning.
	 * Pruning is tree-granular and never evicts trees holding a fully
	 * bulk-loaded scope (see pruneStatements in statementsSlice).
	 */
	MAX_STATEMENTS: 500,
} as const;

/**
 * Bulk "Load all statements" constants (getBulkStatements endpoint + delta listeners)
 */
export const RATE_VIEW = {
	/** While nothing is left to rate, ask again this often at most when answers are added */
	FINISHED_REFRESH_MS: 60 * 1000,
	/** Each person adds up to this much to that wait, so a crowd does not ask together */
	FINISHED_REFRESH_SPREAD_MS: 30 * 1000,
	/** First wait after the sampler call fails; doubles per failure */
	FAILURE_RETRY_BASE_MS: 5 * 1000,
	FAILURE_RETRY_MAX_MS: 5 * 60 * 1000,
	/** Times to ask again when the sampler says there is more but gives nothing new */
	EMPTY_BATCH_RETRIES: 3,
	EMPTY_BATCH_RETRY_MS: 1500,
} as const;

export const BALLOT = {
	/** Paged-in answers a ballot keeps live; beyond this a hide shows after a refresh */
	MAX_LIVE_PAGED: 90,
	/** The server's limit on answers per "combine similar answers" request */
	MAX_COMBINE: 200,
} as const;

export const RANKED_ANSWERS = {
	/** Answers fetched per page of a ranked list */
	PAGE_SIZE: 30,
	/** A list cut to the top pages re-reads its first page this often, tab visible only */
	REFRESH_MS: 60 * 1000,
	/** An answer this person added this recently shows in a cut list, wherever it ranks */
	JUST_ADDED_WINDOW_MS: 10 * 60 * 1000,
} as const;

export const BULK_LOAD = {
	/** Statements fetched per HTTP page */
	PAGE_SIZE: 500,
	/** Watermark safety overlap — delta listeners rewind this far to absorb cache/clock gaps */
	DELTA_OVERLAP_MS: 5000,
	/** Minimum interval between count() aggregation refreshes */
	COUNT_REFRESH_MS: 60000,
	/** How long the "All statements loaded" confirmation stays visible */
	DONE_BANNER_HIDE_MS: 4000,
} as const;

/**
 * Statement search constants (home, subscriptions, whole-tree search).
 * Scoring thresholds shared with the server live in SEARCH_CONFIG (@freedi/shared-types).
 */
export const SEARCH = {
	/** Wait after typing before ranking locally */
	DEBOUNCE_MS: 250,
	/** Wait after typing before calling the searchStatements function */
	SERVER_DEBOUNCE_MS: 500,
	/** Most recently updated subscriptions downloaded for local search */
	SUBSCRIPTIONS_CANDIDATE_LIMIT: 1000,
	/** How long downloaded subscription candidates stay fresh */
	CACHE_TTL_MS: 5 * TIME.MINUTE,
	/** Trees larger than this are searched on the server instead of downloaded */
	SERVER_TREE_THRESHOLD: 1500,
} as const;

/**
 * Follow Me feature constants
 */
export const FOLLOW_ME = {
	WRITE_DEBOUNCE_MS: 1000,
	REDIRECT_DELAY_MS: 300,
} as const;

/**
 * Feature flags
 */
export const FEATURES = {
	ENABLE_ANALYTICS: true,
	ENABLE_SENTRY: true,
	ENABLE_PWA: true,
	ENABLE_NOTIFICATIONS: true,
} as const;

/**
 * PWA Install Prompt Configuration
 */
export const PWA = {
	/** Minimum number of options user must create before showing install prompt */
	MIN_OPTIONS_FOR_PROMPT: 5,
	/** Whether to show prompt after creating first group/statement */
	SHOW_AFTER_GROUP_CREATION: true,
	/** Delay before showing prompt after trigger condition is met (in ms) */
	PROMPT_DELAY: 2 * TIME.SECOND,
	/** How long to wait before allowing prompt to show again after dismissal (in days) */
	PROMPT_COOLDOWN: 7,
} as const;

/**
 * Condensation / Grouped Suggestions — cosine-similarity thresholds for
 * complete-linkage clustering. Calibrated empirically against
 * `text-embedding-3-small` on thematically cohesive short text. The pipeline
 * reads its own copy of this map (see functions/src/condensation/pipeline.ts)
 * so keep the two in sync if you tune these.
 */
export const CONDENSATION_THRESHOLDS = {
	loose: 0.82, // bigger groups, fewer singletons
	balanced: 0.85, // middle ground (default)
	tight: 0.88, // tighter cohesion, more singletons
} as const;

export type CondensationLevelKey = keyof typeof CONDENSATION_THRESHOLDS;

/**
 * Condensation pipeline constants
 */
export const CONDENSATION = {
	/** Default minimum members required to form a cluster */
	MIN_GROUP_SIZE_DEFAULT: 2,
	/** Per-run cap on Gemini merge calls (cost gating) */
	MAX_MERGES_PER_RUN: 25,
	/** Jaccard overlap threshold above which a newly-produced group is matched
	 *  to an existing cluster statement (update in place) rather than creating
	 *  a new one. Below this, a new cluster is created. */
	RECONCILER_JACCARD_THRESHOLD: 0.5,
	/** Lock TTL for the `statements/{parentId}/locks/condensation` doc */
	LOCK_TTL_MS: 5 * TIME.MINUTE,
	/** Chunk size for batched `where(documentId(), 'in', ...)` queries when
	 *  fetching cluster members on drill-down expansion */
	DRILL_BATCH_SIZE: 30,
	/** Scheduler cadence (piggybacks on the existing hybrid-clustering sweep) */
	SCHEDULER_INTERVAL_MS: 15 * TIME.MINUTE,
	/** Centroid-shift threshold that must be exceeded to regenerate a cluster
	 *  title when `titleLockedByCreator` is false */
	TITLE_REGEN_CENTROID_SHIFT: 0.1,
} as const;

/**
 * Per-surface visibility defaults for newly enabled condensation. Matches
 * the UX spec: main + MC default to "both", join defaults to "clusters-only".
 */
export const CONDENSATION_VISIBILITY_DEFAULTS = {
	main: 'both',
	massConsensus: 'both',
	join: 'clusters-only',
} as const;
