/**
 * Type definitions for Sign app
 */

import { Statement, Paragraph as SharedParagraph } from '@freedi/shared-types';
import type { IdentityDisplayMode } from './demographics';

// Re-export from shared-types
export { ParagraphType } from '@freedi/shared-types';
export type { Suggestion } from '@freedi/shared-types';
export type { IdentityDisplayMode } from './demographics';

// Re-export from queries for convenience
export type { Signature, Approval, Comment } from '@/lib/firebase/queries';

/**
 * Sign app extension of Paragraph with additional properties
 * - isNonInteractive: For explanatory text that users cannot interact with
 * - positiveEvaluations / negativeEvaluations: Vote counts from evaluations system
 * - consensus: Calculated consensus score from evaluations
 * - documentApproval: Legacy approval statistics (kept for backward compatibility)
 */
export interface Paragraph extends SharedParagraph {
  isNonInteractive?: boolean;
  positiveEvaluations?: number;
  negativeEvaluations?: number;
  consensus?: number;
  documentApproval?: {
    approved: number;
    totalVoters: number;
    averageApproval: number;
  };
  // Insertion point fields (from Statement.doc)
  isInsertionPoint?: boolean;
  insertionBetween?: {
    beforeParagraphId?: string;
    afterParagraphId?: string;
  };
  consumed?: boolean;
  removed?: boolean;
}

/**
 * Statement type with paragraphs - uses base Statement which now includes paragraphs
 */
export type StatementWithParagraphs = Statement;

// Legacy: Statement with paragraphType (for backwards compatibility)
export type SignParagraph = Statement;

// User approval state for a paragraph
export interface ParagraphApprovalState {
  paragraphId: string;
  isApproved: boolean | null; // null = not yet decided
  approvedAt?: number;
}

// Document signing state
export type SignatureStatus = 'signed' | 'rejected' | 'viewed' | 'pending';

export interface DocumentSigningState {
  documentId: string;
  status: SignatureStatus;
  signedAt?: number;
  paragraphApprovals: Record<string, boolean | null>;
}

// API response types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface SignatureResponse {
  signatureId: string;
  documentId: string;
  signed: SignatureStatus;
  date: number;
}

export interface ApprovalResponse {
  approvalId: string;
  statementId: string;
  approval: boolean;
  createdAt: number;
}

// Document stats for admin panel
export interface DocumentStats {
  totalSignatures: number;
  signedCount: number;
  rejectedCount: number;
  viewedCount: number;
  paragraphCount: number;
  commentCount: number;
}

// View mode for heat map visualization
export type HeatMapMode = 'none' | 'views' | 'support' | 'importance';

// Demographic survey mode
export type DemographicMode = 'disabled' | 'inherit' | 'custom';

// Text direction mode (legacy - kept for backwards compatibility)
export type TextDirection = 'auto' | 'ltr' | 'rtl';

// Table of Contents position mode
export type TocPosition = 'auto' | 'left' | 'right';

// Explanation video display mode
// 'optional' - Button only, user can click to watch
// 'before_viewing' - Video must be dismissed before viewing document
export type ExplanationVideoMode = 'optional' | 'before_viewing';

// Document footer mode
// 'sign' - Classic Sign / Reject buttons
// 'satisfaction' - Satisfaction rating scale (-1 to 1, like/dislike style)
export type FooterMode = 'sign' | 'satisfaction';

// Satisfaction rating values for the satisfaction footer (-1 to 1 scale)
export const SATISFACTION_SCORES = [-1, -0.5, 0, 0.5, 1] as const;
export type SatisfactionScore = (typeof SATISFACTION_SCORES)[number];

// Table of Contents item for navigation
export interface TocItem {
  id: string;          // paragraphId
  text: string;        // Header text (stripped HTML)
  level: number;       // 1-6 for h1-h6
}

// TOC settings interface
export interface TocSettings {
  tocEnabled: boolean;
  tocMaxLevel: number;       // 1-6, default 2 (show h1 and h2)
  tocPosition: TocPosition;  // auto = based on text direction
}

// Header colors type for customizing heading colors
export interface HeaderColors {
  h1?: string;
  h2?: string;
  h3?: string;
  h4?: string;
  h5?: string;
  h6?: string;
}

// Default header colors (shades of blue)
export const DEFAULT_HEADER_COLORS: HeaderColors = {
  h1: '#1e3a5f',
  h2: '#2c5282',
  h3: '#3182ce',
  h4: '#4299e1',
  h5: '#63b3ed',
  h6: '#90cdf4',
};

// Admin settings for a document
export interface DocumentSettings {
  enableComments: boolean;
  enableApproval: boolean;
  enableImportance: boolean;
  enableLikes: boolean;
  enableSuggestions: boolean;
  showScores: boolean;
  /** @deprecated Use requireGoogleLogin instead */
  requireLogin?: boolean;
  /** When true, users must sign in with Google to view and interact */
  requireGoogleLogin: boolean;
  /** When true, hide display names in comments, suggestions, and interactions */
  hideUserIdentity: boolean;
  /** How user identity is shown on interactions: anonymous pseudo-names, account name, or the name collected in the pre-form */
  identityDisplayMode?: IdentityDisplayMode;
  isHidden: boolean;
  heatMapMode: HeatMapMode;
  // Demographic survey settings
  demographicMode: DemographicMode;
  demographicRequired: boolean;
  // Text direction setting (legacy - direction is now derived from language)
  textDirection: TextDirection;
  // Language settings
  defaultLanguage?: string;
  forceLanguage?: boolean;
  // Branding settings
  logoUrl?: string;
  brandName?: string;
  // Table of Contents settings
  tocEnabled: boolean;
  tocMaxLevel: number;
  tocPosition: TocPosition;
  // Accessibility settings
  /** When true, shows interaction buttons as ghosted hints even before hover/tap (for elderly users) */
  enhancedVisibility?: boolean;
  // Header customization settings
  /** When false, headers (h1-h6) won't show interaction buttons */
  allowHeaderReactions?: boolean;
  /** Custom colors for each heading level */
  headerColors?: HeaderColors;
  // Non-interactive element styling
  /** When true, non-interactive elements use normal text color instead of dimmed/disabled styling */
  nonInteractiveNormalStyle?: boolean;
  /** When true, shows signed/rejected counts to all users in the document footer */
  showSignatureCounts?: boolean;
  /** Footer behavior: 'sign' shows Sign/Reject buttons, 'satisfaction' shows a -1..1 satisfaction scale */
  footerMode?: FooterMode;
  /** Research Mode: wordings tested by arguments. Absent means off. */
  researchMode?: boolean;
  /** Researchers are anonymous unless an admin turns this on. */
  researchShowNames?: boolean;
}

// Default branding constants
export const DEFAULT_LOGO_URL = '/wizcol-logo.svg';
export const DEFAULT_BRAND_NAME = 'WizCol-Sign';
export const DEVELOPED_BY_URL = 'https://wizcol.com';

// Default document settings
export const DEFAULT_DOCUMENT_SETTINGS: DocumentSettings = {
  enableComments: true,
  enableApproval: true,
  enableImportance: false,
  enableLikes: true,
  enableSuggestions: false,
  showScores: false,
  requireGoogleLogin: false,
  hideUserIdentity: true,
  isHidden: false,
  heatMapMode: 'none',
  demographicMode: 'disabled',
  demographicRequired: false,
  textDirection: 'auto',
  logoUrl: DEFAULT_LOGO_URL,
  brandName: DEFAULT_BRAND_NAME,
  tocEnabled: false,
  tocMaxLevel: 2,
  tocPosition: 'auto',
  enhancedVisibility: false,
  allowHeaderReactions: false,
  headerColors: DEFAULT_HEADER_COLORS,
  nonInteractiveNormalStyle: false,
  showSignatureCounts: true,
  researchMode: false,
};
