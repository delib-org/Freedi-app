import type { TableAssignment } from '@freedi/shared-types';

/**
 * Closed or published: compute the real seating. Ranked mode with registration still open:
 * compute a trial of the people registered so far.
 */
export function canComputeNow(session: Pick<TableAssignment, 'status' | 'mode'>): boolean {
	if (session.status === 'registrationClosed' || session.status === 'published') return true;

	return session.status === 'registrationOpen' && session.mode === 'ranked';
}
