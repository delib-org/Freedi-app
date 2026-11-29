/**
 * Pre-warm the Cloud Functions behind "Add your idea".
 *
 * MC traffic is light, so `prepareSuggestion` and `mergeStatements` usually
 * scale to zero. A cold Cloud Run container takes ~9 s to boot before our code
 * runs, and each function boots separately: a cold submit-then-merge cost ~30 s.
 *
 * Opening the modal sends one token-less GET to each function. The function
 * answers 401 at once, but Cloud Run has started the instance, and the boot
 * overlaps the time the participant spends typing.
 */
import { TIME } from '@/constants/common';

/** Long enough for the request to reach Cloud Run; the boot continues after we stop waiting. */
export const WARM_REQUEST_TIMEOUT_MS = 3 * TIME.SECOND;
/** One ping per function per server instance per minute is plenty: Cloud Run idles for ~15 min. */
export const WARM_THROTTLE_MS = TIME.MINUTE;

/** `process.env`, or a plain object in tests. Reads CHECK_SIMILARITIES_, PREPARE_SUGGESTION_ and MERGE_STATEMENTS_ENDPOINT. */
export type SuggestionEndpointEnv = Readonly<Record<string, string | undefined>>;

/** `prepareSuggestion` lives on the same host as the similarity function; only the name differs. */
export function resolvePrepareEndpoint(env: SuggestionEndpointEnv): string | undefined {
  return (
    env.PREPARE_SUGGESTION_ENDPOINT ||
    env.CHECK_SIMILARITIES_ENDPOINT?.replace('findSimilarStatements', 'prepareSuggestion').replace(
      'checkForSimilarStatements',
      'prepareSuggestion'
    )
  );
}

/** The functions a participant reaches after pressing submit, in the order they reach them. */
export function getWarmTargets(env: SuggestionEndpointEnv): string[] {
  const targets = [resolvePrepareEndpoint(env), env.MERGE_STATEMENTS_ENDPOINT];

  return targets.filter((endpoint): endpoint is string => Boolean(endpoint));
}

const lastWarmedAt = new Map<string, number>();

/** Clears the throttle; tests only. */
export function resetWarmThrottle(): void {
  lastWarmedAt.clear();
}

interface WarmOptions {
  fetchImpl?: typeof fetch;
  now?: number;
}

/**
 * Pings each endpoint not pinged in the last minute. Never throws: a failed
 * warm-up only means the real request may start cold, as it did before.
 * Returns the endpoints it pinged.
 */
export async function warmCloudFunctions(
  endpoints: string[],
  { fetchImpl = fetch, now = Date.now() }: WarmOptions = {}
): Promise<string[]> {
  const due = endpoints.filter((endpoint) => now - (lastWarmedAt.get(endpoint) ?? 0) >= WARM_THROTTLE_MS);
  due.forEach((endpoint) => lastWarmedAt.set(endpoint, now));

  await Promise.allSettled(
    due.map((endpoint) =>
      fetchImpl(endpoint, {
        method: 'GET',
        cache: 'no-store',
        signal: AbortSignal.timeout(WARM_REQUEST_TIMEOUT_MS),
      })
    )
  );

  return due;
}
