import type { CallableRequest } from 'firebase-functions/v2/https';
import type { RateBudget } from '../config/rateBudgets';
import { enforceCallableRateLimit } from '../utils/rateLimit';
import { requireId } from './classroomAccess';

/**
 * The rate budget of a member-callable classroom function, counted per uid and
 * per lesson (or table): a student spamming one lesson does not spend their
 * budget in another. Runs before any read of the lesson, so a flood costs one
 * small transaction per call, not an AI check or a read of every subscription.
 *
 * `scopeId` is validated as a Firestore id here (it becomes part of the counter
 * id); a bad one is refused as `invalid-argument`, as the callable would.
 */
export async function enforceClassRateLimit(
	request: CallableRequest<unknown>,
	budget: RateBudget,
	uid: string,
	scopeId: unknown,
	scopeName: string,
): Promise<void> {
	const scope = requireId(scopeId, scopeName);
	await enforceCallableRateLimit(request, budget, uid, scope);
}
