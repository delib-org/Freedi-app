/**
 * Heat Map Type Definitions
 * Types for paragraph heat map visualization feature
 */

/**
 * Available heat map types
 * - approval: Shows approval rate percentage for each paragraph
 * - comments: Shows comment count/activity per paragraph
 * - rating: Shows average evaluation score per paragraph
 * - viewership: Shows percentage of users who viewed the paragraph (5+ seconds)
 * - suggestions: Shows suggestion count per paragraph
 * - none: Heat map disabled
 */
export type HeatMapType = 'approval' | 'comments' | 'rating' | 'viewership' | 'suggestions' | ResearchHeatType | 'none';

/**
 * Research Mode only, from the score of each paragraph's current text:
 * - corroboration: how well it holds up to the arguments (0 to 1)
 * - evaluation: what people want (-1 to 1)
 * - combined: both, the score that decides a replacement (-1 to 1)
 */
export type ResearchHeatType = 'corroboration' | 'evaluation' | 'combined';

export const RESEARCH_HEAT_TYPES: readonly ResearchHeatType[] = ['corroboration', 'evaluation', 'combined'];

export function isResearchHeatType(type: HeatMapType): type is ResearchHeatType {
  return (RESEARCH_HEAT_TYPES as readonly HeatMapType[]).includes(type);
}

/** Filled in the browser from the Research Mode view; paragraphId -> value. */
export interface ResearchHeatData {
  corroboration: Record<string, number>;
  evaluation: Record<string, number>;
  evaluationCount: Record<string, number>;
  combined: Record<string, number>;
}

/**
 * Heat intensity levels (1-5)
 * Used for visual representation scaling
 */
export type HeatLevel = 1 | 2 | 3 | 4 | 5;

/**
 * Heat map value for a single paragraph
 */
export interface HeatMapValue {
  type: HeatMapType;
  level: HeatLevel;
  rawValue: number;
  displayValue: string;
}

/**
 * Complete heat map data for a document
 * Maps paragraphId to their respective values
 */
export interface HeatMapData {
  approval: Record<string, number>;    // paragraphId -> score (-1 to 1)
  approvalCount: Record<string, number>;  // paragraphId -> number of voters - used for display
  comments: Record<string, number>;    // paragraphId -> count
  rating: Record<string, number>;      // paragraphId -> average (0-5)
  viewership: Record<string, number>;  // paragraphId -> percentage (0-100) - used for heat level calculation
  viewershipCount: Record<string, number>;  // paragraphId -> viewer count - used for display
  suggestions: Record<string, number>; // paragraphId -> suggestion count
}

/**
 * Paragraph view record for viewership tracking
 */
export interface ParagraphView {
  viewId: string;           // `${visitorId}--${paragraphId}`
  paragraphId: string;
  visitorId: string;        // anonymous or user ID
  documentId: string;
  viewedAt: number;         // timestamp in milliseconds
  duration: number;         // seconds in viewport (minimum 5)
}

/**
 * Heat map configuration
 */
export interface HeatMapConfig {
  type: HeatMapType;
  isEnabled: boolean;
  showBadges: boolean;
  showLegend: boolean;
}

/**
 * Heat map thresholds for level calculation
 */
export interface HeatMapThresholds {
  approval: readonly [number, number, number, number]; // [level2, level3, level4, level5]
  comments: readonly [number, number, number, number];
  rating: readonly [number, number, number, number];
  viewership: readonly [number, number, number, number];
  suggestions: readonly [number, number, number, number];
  corroboration: readonly [number, number, number, number];
  evaluation: readonly [number, number, number, number];
  combined: readonly [number, number, number, number];
}

/**
 * Default thresholds for heat level calculation
 */
export const HEAT_MAP_THRESHOLDS: HeatMapThresholds = {
  // Approval (-1 to 1 scale): L1=-1 to -0.5 (red), L2=-0.5 to -0.1, L3=-0.1 to 0.1 (yellow), L4=0.1 to 0.5, L5=0.5 to 1 (green)
  approval: [-0.5, -0.1, 0.1, 0.5],
  // Comments: 1 = L1, 2-4 = L2, 5-9 = L3, 10-19 = L4, 20+ = L5
  comments: [2, 5, 10, 20],
  // Rating: 0-1.4 = L1, 1.5-2.4 = L2, 2.5-3.4 = L3, 3.5-4.4 = L4, 4.5-5.0 = L5
  rating: [1.5, 2.5, 3.5, 4.5],
  // Viewership: <20% = L1, 20-39% = L2, 40-59% = L3, 60-79% = L4, 80%+ = L5
  viewership: [20, 40, 60, 80],
  // Suggestions: 1 = L1, 2-3 = L2, 4-6 = L3, 7-10 = L4, 11+ = L5
  suggestions: [2, 4, 7, 11],
  // Corroboration (0 to 1): an untested text stays at 0.5, the middle level
  corroboration: [0.3, 0.45, 0.55, 0.7],
  // Evaluation and combined (-1 to 1): as approval
  evaluation: [-0.5, -0.1, 0.1, 0.5],
  combined: [-0.5, -0.1, 0.1, 0.5],
} as const;

/**
 * Calculate heat level from raw value
 */
export function calculateHeatLevel(
  value: number,
  type: Exclude<HeatMapType, 'none'>
): HeatLevel {
  const thresholds = HEAT_MAP_THRESHOLDS[type];

  if (value >= thresholds[3]) return 5;
  if (value >= thresholds[2]) return 4;
  if (value >= thresholds[1]) return 3;
  if (value >= thresholds[0]) return 2;
  return 1;
}

/**
 * Format raw value to display string
 */
export function formatHeatValue(
  value: number,
  type: Exclude<HeatMapType, 'none'>,
  count?: number
): string {
  switch (type) {
    case 'approval': {
      // Show as signed decimal (-1 to +1) followed by the number of voters
      const sign = value > 0 ? '+' : '';
      const avg = `${sign}${value.toFixed(1)}`;

      return count !== undefined ? `${avg} (${count})` : avg;
    }
    case 'viewership':
      // Display actual viewer count instead of percentage
      return count !== undefined ? count.toString() : Math.round(value).toString();
    case 'comments':
      return value.toString();
    case 'rating':
      return value.toFixed(1);
    case 'suggestions':
      return value.toString();
    case 'corroboration':
      return `${Math.round(value * 100)}%`;
    case 'evaluation':
    case 'combined': {
      const signed = `${value > 0 ? '+' : ''}${value.toFixed(2)}`;

      return count !== undefined ? `${signed} (${count})` : signed;
    }
  }
}

/**
 * Get heat map value for a paragraph
 */
export function getHeatMapValue(
  paragraphId: string,
  type: Exclude<HeatMapType, 'none' | ResearchHeatType>,
  data: HeatMapData
): HeatMapValue | null {
  const rawValue = data[type][paragraphId];

  if (rawValue === undefined || rawValue === null) {
    return null;
  }

  // For viewership show the viewer count; for approval show the number of voters
  let count: number | undefined;
  if (type === 'viewership') {
    count = data.viewershipCount?.[paragraphId];
  } else if (type === 'approval') {
    count = data.approvalCount?.[paragraphId];
  }

  return {
    type,
    level: calculateHeatLevel(rawValue, type),
    rawValue,
    displayValue: formatHeatValue(rawValue, type, count),
  };
}

/**
 * Get a Research Mode heat map value for a paragraph
 */
export function getResearchHeatValue(
  paragraphId: string,
  type: ResearchHeatType,
  data: ResearchHeatData
): HeatMapValue | null {
  const rawValue = data[type][paragraphId];
  if (rawValue === undefined) return null;
  const count = type === 'evaluation' ? data.evaluationCount[paragraphId] : undefined;

  return {
    type,
    level: calculateHeatLevel(rawValue, type),
    rawValue,
    displayValue: formatHeatValue(rawValue, type, count),
  };
}

/**
 * Heat map color configuration
 * Maps heat types to their color CSS variables
 */
export const HEAT_MAP_COLORS = {
  approval: {
    low: 'var(--heat-approval-low)',
    high: 'var(--heat-approval-high)',
    border: 'var(--heat-approval-border)',
  },
  comments: {
    low: 'var(--heat-comments-low)',
    high: 'var(--heat-comments-high)',
    border: 'var(--heat-comments-border)',
  },
  rating: {
    low: 'var(--heat-rating-low)',
    high: 'var(--heat-rating-high)',
    border: 'var(--heat-rating-border)',
  },
  viewership: {
    low: 'var(--heat-viewership-low)',
    high: 'var(--heat-viewership-high)',
    border: 'var(--heat-viewership-border)',
  },
  suggestions: {
    low: 'var(--heat-suggestions-low)',
    high: 'var(--heat-suggestions-high)',
    border: 'var(--heat-suggestions-border)',
  },
} as const;

// ============================================
// Demographic Filter Types (Admin-only feature)
// ============================================

/**
 * Demographic filter state for heatmap
 */
export interface DemographicFilter {
  /** ID of the demographic question being filtered on */
  questionId: string | null;
  /** Label of the question for display */
  questionLabel: string | null;
  /** Value of the selected segment */
  segmentValue: string | null;
  /** Label of the segment for display */
  segmentLabel: string | null;
}

/**
 * Initial/empty demographic filter state
 */
export const EMPTY_DEMOGRAPHIC_FILTER: DemographicFilter = {
  questionId: null,
  questionLabel: null,
  segmentValue: null,
  segmentLabel: null,
};

/**
 * Segment metadata returned from API
 */
export interface SegmentMetadata {
  questionId: string;
  questionLabel: string;
  segmentValue: string;
  segmentLabel: string;
  respondentCount: number;
}

/**
 * Extended heatmap data with demographic segment info
 */
export interface DemographicHeatMapData extends HeatMapData {
  segment: SegmentMetadata | null;
}

/**
 * Available demographic option for filtering
 */
export interface DemographicFilterOption {
  questionId: string;
  question: string;
  options: Array<{
    value: string;
    label: string;
    count: number;
  }>;
}

/**
 * Check if a demographic filter is active
 */
export function isDemographicFilterActive(filter: DemographicFilter): boolean {
  return filter.questionId !== null && filter.segmentValue !== null;
}
