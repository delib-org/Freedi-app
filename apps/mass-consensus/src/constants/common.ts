/**
 * Common Constants for Mass Consensus
 *
 * Centralized constants to replace magic numbers throughout the codebase
 * Following CLAUDE.md guidelines
 */

/**
 * Time constants (in milliseconds)
 */
export const TIME = {
  SECOND: 1000,
  MINUTE: 60 * 1000,
  HOUR: 60 * 60 * 1000,
  DAY: 24 * 60 * 60 * 1000,
} as const;

/**
 * UI constants (in milliseconds)
 */
export const UI = {
  DEBOUNCE_DELAY: 300,
  FORM_RESET_DELAY: 300,
  AUTO_REDIRECT_SECONDS: 3,
  LOADER_TICK_INTERVAL: 150,
  LOADER_TIME_UPDATE_INTERVAL: 1000,
  LOADER_CANCEL_THRESHOLD: 30, // seconds
  ANIMATION_DURATION: 200,
  /** Quiet time after the last edit before the admin editor autosaves */
  AUTOSAVE_DELAY: 800,
  /** How long the "participants can't add options" notice stays up */
  ADD_DISABLED_TOAST_MS: 5000,
  /** How long the "got it" and "your answer was added" toasts stay up */
  PENDING_ANSWER_TOAST_MS: 4000,
  /** Quiet time before the picker asks for "Similar by meaning" (each call costs an embedding) */
  MEANING_SEARCH_DEBOUNCE: 600,
  /** How long the "Undo" toast stays up after a survey question is removed */
  UNDO_REMOVE_TOAST_MS: 10000,
} as const;

/**
 * Limits on the question ids a survey request may name.
 */
export const SURVEY_QUESTIONS = {
  /** Most ids whose ownership one request may ask us to check (each costs several reads) */
  MAX_IDS_CHECKED_PER_REQUEST: 200,
} as const;

/**
 * Limits for the admin question-picker search. Search scans everything the
 * admin can access (any age), so these only guard against runaway reads.
 */
export const QUESTION_SEARCH = {
  /** Documents read per Firestore page while scanning the admin's own questions */
  SCAN_PAGE_SIZE: 500,
  /** Most of the admin's own questions a single search will scan */
  MAX_CREATOR_DOCS: 5000,
  /** Most admin-subscription statements a single search will look up */
  MAX_ADMIN_IDS: 1500,
  /** Admin-subscription statements looked up when browsing without a search */
  BROWSE_ADMIN_IDS: 90,
  /** Most recently-removed question ids kept on a survey (newest first) */
  MAX_REMOVED_IDS: 20,
  /** Most sibling questions read per suggestion lookup */
  MAX_SIBLING_DOCS: 200,
  /** Firestore 'in' query limit */
  IN_QUERY_BATCH: 30,
} as const;

/**
 * Validation constants
 */
export const VALIDATION = {
  MIN_SOLUTION_LENGTH: 3,
  MAX_SOLUTION_LENGTH: 500,
  MAX_SIMILAR_SOLUTIONS_DISPLAY: 3,
  MIN_STATEMENT_LENGTH: 10, // Minimum length for proposals/statements
  MAX_STATEMENT_LENGTH: 500, // Maximum length for proposals/statements
} as const;

/**
 * Loader stage configuration
 */
export const LOADER_STAGES = {
  CONTENT_CHECK: {
    progressStart: 0,
    progressEnd: 25,
    duration: 8, // seconds
  },
  SIMILARITY_SEARCH: {
    progressStart: 25,
    progressEnd: 60,
    duration: 10,
  },
  COMPARISON: {
    progressStart: 60,
    progressEnd: 85,
    duration: 7,
  },
  FINALIZING: {
    progressStart: 85,
    progressEnd: 100,
    duration: 5,
  },
} as const;

/**
 * Progress bar constants
 */
export const PROGRESS = {
  INCREMENT_PERCENT: 0.5,
  MAX_PERCENT: 100,
} as const;

/**
 * API constants
 */
export const API = {
  REQUEST_TIMEOUT: 30 * TIME.SECOND,
  MAX_DURATION_MESSAGE: 'This may take up to 30 seconds',
} as const;

/**
 * Phrasing help: a participant asks AI for a clear, neutral wording of their
 * answer before adding it (same server prompt as the main app).
 */
export const PHRASING_HELP = {
  /** How long a phone waits for a proposal before the request is given up. */
  REQUEST_TIMEOUT_MS: 20 * TIME.SECOND,
  /** Failures in a row after which the help is shown as unavailable for this box. */
  MAX_FAILURES_IN_A_ROW: 2,
  /** Longest text the server accepts (functions: PHRASING_MAX_INPUT_LENGTH). */
  MAX_INPUT_LENGTH: 6000,
} as const;

/**
 * Swipe interaction constants
 */
export const SWIPE = {
  // Swipe distance thresholds (in pixels) for new rating scale
  // Maps swipe distance to agreement levels (-1 to +1)
  AGREE_THRESHOLD: 80, // px - threshold for "agree" (+0.5)
  STRONGLY_AGREE_THRESHOLD: 160, // px - threshold for "strongly agree" (+1)
  DISAGREE_THRESHOLD: -80, // px - threshold for "disagree" (-0.5)
  STRONGLY_DISAGREE_THRESHOLD: -160, // px - threshold for "strongly disagree" (-1)
  ROTATION_FACTOR: 20, // degrees per 100px

  // Animation (in milliseconds)
  SWIPE_DURATION: 300, // ms
  CARD_ENTER_DURATION: 400, // ms
  CARD_STACK_OFFSET: 10, // px between stacked cards

  // Fitting the card on screen
  CARD_MIN_FIT_HEIGHT: 260, // px - never squash the card below this
  CARD_BOTTOM_GAP: 8, // px - space between the card and the bottom bar
  AXIS_LOCK_DISTANCE: 8, // px - movement before a touch on scrollable text is a scroll or a swipe

  // UX Flow
  PROPOSAL_PROMPT_INTERVAL: 7, // Show "propose idea" after N cards
  BATCH_SIZE: 10, // Load N cards at a time
  PRELOAD_AHEAD: 3, // Preload next N cards
} as const;

/**
 * Rating values (-1 to +1 scale with 0.5 increments)
 * Designed for precise agreement measurement in consensus building
 *
 * Scale mapping:
 * -1.0 = Strongly Disagree (clear opposition)
 * -0.5 = Disagree (mild opposition)
 *  0.0 = Neutral (no strong opinion)
 * +0.5 = Agree (mild support)
 * +1.0 = Strongly Agree (clear support)
 */
export const RATING = {
  STRONGLY_DISAGREE: -1,
  DISAGREE: -0.5,
  NEUTRAL: 0,
  AGREE: 0.5,
  STRONGLY_AGREE: 1,
} as const;

/**
 * Zone-based swipe interaction constants
 * For zone-based rating system (5 vertical strips)
 */
export const ZONES = {
  TOTAL_ZONES: 5,
  CENTER_ZONE_INDEX: 2,
  ZONE_WIDTH_PERCENT: 20,
  STRIP_IDLE_OPACITY: 0.45, // Visible zone strips for clear UX
  STRIP_DRAGGING_OPACITY: 0.7, // All strips during drag
  STRIP_ACTIVE_OPACITY: 0.9, // Active zone during drag
  CARD_DIM_OPACITY: 0.4,
  VERTICAL_SWIPE_THRESHOLD: 100, // px upward for neutral
  HORIZONTAL_SWIPE_THRESHOLD: 60, // px horizontal minimum to commit rating
} as const;

/**
 * How strongly evaluation cards are tinted (survey setting `cardColorIntensity`).
 * 1 = the full palette, 0 = plain white cards. Only the card background fades.
 */
export const CARD_COLOR_INTENSITY = {
  MIN: 0,
  MAX: 1,
  DEFAULT: 1,
  /** Admin slider step, in percent */
  STEP_PERCENT: 10,
  /** CSS custom property the card styles read */
  CSS_VAR: '--card-color-intensity',
} as const;

/**
 * Admin "Top agreements" panel: options shown per question before
 * "show more", and the most the API returns per question.
 */
export const TOP_AGREEMENTS = {
  INITIAL_VISIBLE: 10,
  PAGE_SIZE: 10,
  MAX_PER_QUESTION: 100,
} as const;

/**
 * Participant accessibility settings (theme, contrast, text size).
 * Kept in a cookie so the server renders <html> with them — no flash.
 */
export const ACCESSIBILITY = {
  COOKIE: 'mc-a11y',
  /** One year, in seconds */
  COOKIE_MAX_AGE_S: 60 * 60 * 24 * 365,
  /** Root font-size steps, in percent of the browser default */
  FONT_SCALE_STEPS: [87.5, 100, 112.5, 125, 150],
  DEFAULT_FONT_SCALE: 100,
  THEMES: ['system', 'light', 'dark'],
  DEFAULT_THEME: 'system',
} as const;

/**
 * Zone configuration for zone-based swipe system
 * Maps zone indices to ratings and visual elements
 * Universal layout: Negative (left/red) to Positive (right/green)
 */
export const ZONE_CONFIG = [
  { index: 0, rating: RATING.STRONGLY_DISAGREE, emoji: '🚫' },
  { index: 1, rating: RATING.DISAGREE, emoji: '👎' },
  { index: 2, rating: RATING.NEUTRAL, emoji: '↑' },
  { index: 3, rating: RATING.AGREE, emoji: '👍' },
  { index: 4, rating: RATING.STRONGLY_AGREE, emoji: '🎉' },
] as const;

/**
 * Rating display configuration
 * Maps rating values to their visual representation
 */
export const RATING_CONFIG = {
  [RATING.STRONGLY_AGREE]: {
    emoji: '🎉',
    labelKey: 'Strongly Agree',
    shortLabelKey: 'Strong Yes',
    variant: 'strongly-agree',
    direction: 'right' as const,
  },
  [RATING.AGREE]: {
    emoji: '👍',
    labelKey: 'Agree',
    shortLabelKey: 'Yes',
    variant: 'agree',
    direction: 'right' as const,
  },
  [RATING.NEUTRAL]: {
    emoji: '🤔',
    labelKey: 'Neutral',
    shortLabelKey: 'Unsure',
    variant: 'neutral',
    direction: 'up' as const, // Neutral swipes upward
  },
  [RATING.DISAGREE]: {
    emoji: '👎',
    labelKey: 'Disagree',
    shortLabelKey: 'No',
    variant: 'disagree',
    direction: 'left' as const,
  },
  [RATING.STRONGLY_DISAGREE]: {
    emoji: '🚫',
    labelKey: 'Strongly Disagree',
    shortLabelKey: 'Strong No',
    variant: 'strongly-disagree',
    direction: 'left' as const,
  },
} as const;

/**
 * Email notification constants
 */
export const EMAIL_NOTIFICATIONS = {
  TOKEN_LENGTH: 32, // bytes (64 hex chars)
  CONFIRMATION_EXPIRY: 7 * TIME.DAY,
  DIGEST_SEND_HOUR: 9, // 9 AM
  MIN_ACTIVITY_FOR_DIGEST: 1,
  RATE_LIMIT_PER_HOUR: 5,
} as const;

/**
 * Comment constants
 */
export const COMMENT = {
  MIN_LENGTH: 3,
  MAX_LENGTH: 200,
} as const;

/**
 * Card image constants (an admin's picture on a swipe card)
 * The size cap mirrors storage.rules for statements/{statementId}/**.
 * SVG is left out on purpose: it can carry script, and the file is public.
 */
export const CARD_IMAGE = {
  MAX_BYTES: 5 * 1024 * 1024,
  ALLOWED_TYPES: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
  ALT_MAX_LENGTH: 200,
} as const;

/**
 * Error messages
 */
export const ERROR_MESSAGES = {
  GENERIC: 'An unexpected error occurred. Please try again.',
  NETWORK: 'Network error. Please check your connection and try again.',
  VALIDATION: 'Please check your input and try again.',
  MISSING_INPUT: 'Please provide a valid solution and ensure you are logged in.',
  INAPPROPRIATE_CONTENT: "This didn't quite fit here. Please rephrase and try again.",
  LIMIT_REACHED: "You've reached the maximum number of solutions for this question.",
  SUBMIT_FAILED: 'Failed to submit solution',
  CHECK_SIMILAR_FAILED: 'Unable to check for similar solutions. Please try again.',
  MERGE_FAILED: 'Failed to merge with existing solution. Please try again.',
  /** i18n key: the question is "admin options only" (see ADD_OPTION_CODES.DISABLED) */
  ADD_DISABLED: "Participants can't add options to this question",
} as const;

/**
 * Machine-readable `code` values the add-option routes (submit / merge /
 * prepare) return with a refusal, so a client can tell them apart.
 */
export const ADD_OPTION_CODES = {
  /** Participants may not add options to this question (admin options only) */
  DISABLED: 'ADD_DISABLED',
} as const;

/**
 * recalculateIndices may run up to 300 s on the server; the Firebase SDK gives up
 * after 70 s by default and would show a false failure for a large question.
 */
export const RECALCULATE_CALL_TIMEOUT_MS = 310_000;
