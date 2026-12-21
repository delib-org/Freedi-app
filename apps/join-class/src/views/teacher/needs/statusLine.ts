import { NEEDS_STEP_KEY } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { sideChosen } from '@/lib/classroom/rosterPrivacy';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { t } from '@/lib/i18n';
import { hasFailedWork, stepAt } from '@/lib/needs/gameState';

/** The class in numbers. Class totals only: no name, and no side, ever reaches the stage. */
export interface ClassCounts {
	joined: number;
	ready: number;
	chosen: number;
}

export function countClass(roster: readonly RosterSubscription[]): ClassCounts {
	const students = new Set(rosterStudents(roster).map((student) => student.uid));
	const subs = roster.filter((sub) => students.has(sub.userId));

	return {
		joined: subs.length,
		ready: subs.filter((sub) => typeof sub.needsReadyAt === 'number').length,
		chosen: subs.filter(sideChosen).length,
	};
}

/** One line on the bar. `null` counts are not read yet and show as "…". */
export function statusText(game: ClassNeedsGame, counts: ClassCounts | null): string {
	if (hasFailedWork(game)) return t('needs.bar.failed');
	if (!counts) return '…';
	const key = stepAt(game)?.key;
	const n = counts.joined;
	if (key === NEEDS_STEP_KEY.waiting) return t('needs.status.waiting', { n, k: counts.ready });
	if (key === NEEDS_STEP_KEY.side) return t('needs.status.side', { n, k: counts.chosen });

	return t('needs.status.joined', { n });
}
