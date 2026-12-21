import { NEEDS_PART, NEEDS_STEP_KEY } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { sideChosen } from '@/lib/classroom/rosterPrivacy';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { t } from '@/lib/i18n';
import { hasFailedWork, partAt, stepAt } from '@/lib/needs/gameState';

/** The class in numbers. Class totals only: no name, and no side, ever reaches the stage. */
export interface ClassCounts {
	joined: number;
	ready: number;
	chosen: number;
	seated: number;
	/** Needs that were sent; null until they are read. */
	sent: number | null;
	/** Students who picked all they may pick; null until the server says. */
	picked: number | null;
}

export function countClass(
	roster: readonly RosterSubscription[],
	{ sent, picked }: Pick<ClassCounts, 'sent' | 'picked'>,
): ClassCounts {
	const students = new Set(rosterStudents(roster).map((student) => student.uid));
	const subs = roster.filter((sub) => students.has(sub.userId));

	return {
		joined: subs.length,
		ready: subs.filter((sub) => typeof sub.needsReadyAt === 'number').length,
		chosen: subs.filter(sideChosen).length,
		seated: subs.filter((sub) => Boolean(sub.tableId)).length,
		sent,
		picked,
	};
}

function mixText(game: ClassNeedsGame): string {
	if (!hasFailedWork(game)) return t('needs.mix.running');

	return t(game.mix?.rawCount === 0 ? 'needs.mix.nobody' : 'needs.mix.failed');
}

/** Steps 5 and 6: what came from the class so far. Null at every other moment. */
function needsText(game: ClassNeedsGame, counts: ClassCounts | null): string | null {
	const part = partAt(game)?.key;
	const n = counts?.joined ?? '…';
	if (part === NEEDS_PART.mixing) return mixText(game);
	if (part === NEEDS_PART.review) return t('needs.status.review', { k: game.needs.length });
	if (part === NEEDS_PART.pick) return t('needs.status.pick', { n, k: counts?.picked ?? '…' });
	const writing = stepAt(game)?.key === NEEDS_STEP_KEY.needs && part === NEEDS_PART.write;

	return writing ? t('needs.status.sent', { n, k: counts?.sent ?? '…' }) : null;
}

/** One line on the bar. `null` counts are not read yet and show as "…". */
export function statusText(game: ClassNeedsGame, counts: ClassCounts | null): string {
	const needs = needsText(game, counts);
	if (needs) return needs;
	if (hasFailedWork(game)) return t('needs.bar.failed');
	if (!counts) return '…';
	const key = stepAt(game)?.key;
	const n = counts.joined;
	if (key === NEEDS_STEP_KEY.waiting) return t('needs.status.waiting', { n, k: counts.ready });
	if (key === NEEDS_STEP_KEY.side) return t('needs.status.side', { n, k: counts.chosen });
	if (key === NEEDS_STEP_KEY.tables) return t('needs.status.seated', { n, k: counts.seated });

	return t('needs.status.joined', { n });
}
