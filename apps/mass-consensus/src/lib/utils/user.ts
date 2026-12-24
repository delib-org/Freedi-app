/**
 * Anonymous user management utilities
 * Handles user identification without authentication
 */

import { readStorage, writeStorage } from './safeStorage';

const USER_ID_KEY = 'anonymousUserId';

/**
 * Generate a unique anonymous user ID
 */
export function generateAnonymousUserId(): string {
  return `anon_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
}

function readUserIdCookie(): string | null {
  try {
    if (typeof document === 'undefined' || !document.cookie) return null;
    const match = document.cookie.match(/(?:^|;\s*)userId=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

/**
 * Get or create anonymous user ID (client-side only)
 * This function should only be called in client components.
 *
 * Resilient to environments where localStorage is blocked (SecurityError) —
 * falls back to the `userId` cookie set by middleware, then to an in-memory id.
 */
export function getOrCreateAnonymousUser(): string {
  if (typeof window === 'undefined') {
    throw new Error('getOrCreateAnonymousUser can only be called on client-side');
  }

  const storedId = readStorage(USER_ID_KEY);
  if (storedId) return storedId;

  const cookieId = readUserIdCookie();
  if (cookieId) {
    writeStorage(USER_ID_KEY, cookieId);
    return cookieId;
  }

  const newId = generateAnonymousUserId();
  writeStorage(USER_ID_KEY, newId);

  return newId;
}

const pseudoNameAdjectives = [
  'Clear', 'Thoughtful', 'Curious', 'Insightful', 'Creative',
  'Analytical', 'Observant', 'Mindful', 'Reflective', 'Intuitive',
  'Logical', 'Wise', 'Bright', 'Deep', 'Fair',
  'Open', 'Sharp', 'Quick', 'Keen', 'Bold',
];

const pseudoNameNouns = [
  'Thought', 'Mind', 'Voice', 'Perspective', 'View',
  'Insight', 'Question', 'Explorer', 'Thinker', 'Observer',
  'Analyst', 'Contributor', 'Participant', 'Learner', 'Seeker',
  'Scholar', 'Listener', 'Speaker', 'Idea', 'Vision',
];

/**
 * Generate a deterministic display name for anonymous users.
 * Same userId always produces the same distinguished name.
 * @param userId - Anonymous user ID
 */
export function getAnonymousDisplayName(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = ((hash << 5) - hash) + userId.charCodeAt(i);
    hash |= 0;
  }
  hash = Math.abs(hash);

  const adjIdx = hash % pseudoNameAdjectives.length;
  const nounIdx = Math.floor(hash / pseudoNameAdjectives.length) % pseudoNameNouns.length;
  const number = (hash % 999) + 1;

  return `${pseudoNameAdjectives[adjIdx]} ${pseudoNameNouns[nounIdx]} ${number}`;
}
