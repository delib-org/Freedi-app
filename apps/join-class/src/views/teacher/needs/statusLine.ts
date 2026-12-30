import { NEEDS_PART, NEEDS_STEP_KEY, groupPaceOf, guidingRoundOf } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { sideChosen } from '@/lib/classroom/rosterPrivacy';
import type { RosterSubscription } from '@/lib/classroom/rosterPrivacy';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { hasFailedWork, partAt, stepAt } from '@/lib/needs/gameState';
import { groupProposals } from '@/lib/needs/groupProposals';
import { improvingCounts, ratedLine } from '@/lib/needs/teacherProposals';
import type { StageCounts } from '@/lib/needs/stageCounts';
import { hasQuestion } from './groupQuestion';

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
	comparing: StageCounts['comparing'];
	/** The rating step's numbers; null until the server says, and at every other step. */
	rating?: StageCounts['rating'];
}

export function countClass(
	roster: readonly RosterSubscription[],
	{
		sent,
		picked,
		comparing,
		rating,
	}: Pick<ClassCounts, 'sent' | 'picked' | 'comparing' | 'rating'>,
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
		comparing,
		rating,
	};
}

function mixText(game: ClassNeedsGame): string {
	if (!hasFailedWork(game)) return t('needs.mix.running');

	return t(game.mix?.rawCount === 0 ? 'needs.mix.nobody' : 'needs.mix.failed');
}

/** The investigation questions: how many groups chose, or the round they talk in. */
function guidingText(game: ClassNeedsGame): string | null {
	const now = guidingRoundOf(game);
	if (!now) return null;
	if (!now.choosing) return t('needs.questions.round', { n: now.round + 1, max: now.max });
	const groups = classState.tables.filter(({ memberUids }) => memberUids.length > 0);
	const k = groups.filter((table) => hasQuestion(game, table)).length;

	return t('needs.status.questions', { k, n: groups.length });
}

/** 'ownPace' games, a round before the writing: how many groups went on to write by themselves. */
function writingGroupsText(game: ClassNeedsGame): string | null {
	const key = stepAt(game)?.key;
	const writes = key === NEEDS_STEP_KEY.needs || key === NEEDS_STEP_KEY.groupProposal;
	if (!game.plan.rules.ownPace || !writes || partAt(game)?.key !== NEEDS_PART.round) return null;
	const groups = classState.tables.filter(({ memberUids }) => memberUids.length > 0);
	if (groups.length === 0) return null;
	const k = groups.filter(
		(table) => groupPaceOf(game, table, serverNow()).partIndex > game.partIndex,
	).length;

	return k === groups.length
		? t('console.ready')
		: t('needs.status.groups_writing', { k, n: groups.length });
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

/** Step 8 of a game that rates: who finished a first set, or how many groups sent a new text. */
function ratingText(game: ClassNeedsGame, counts: ClassCounts | null): string | null {
	if (stepAt(game)?.key !== NEEDS_STEP_KEY.rate) return null;
	const part = partAt(game)?.key;
	// Lane 3: how many proposals there are to read, and how many are worth a look.
	if (part === NEEDS_PART.gather || part === NEEDS_PART.teacherRead) return t('needs.check.wait');
	if (part === NEEDS_PART.dealing) {
		return t(hasFailedWork(game) ? 'needs.rate.too_few' : 'needs.compare.dealing');
	}
	if (part === NEEDS_PART.improve) {
		const all = groupProposals.all;
		const { sentNew, groups } = all ? improvingCounts(game, all) : { sentNew: '…', groups: '…' };

		return t('needs.status.improved', { k: sentNew, n: groups });
	}

	const rated = ratedLine(counts?.rating);

	return t(rated.key, rated.params);
}

/** Steps 7 to 9: the groups' proposals and what the class made of them. Null at every other moment. */
function proposalsText(game: ClassNeedsGame, counts: ClassCounts | null): string | null {
	const key = stepAt(game)?.key;
	const part = partAt(game)?.key;
	if (key === NEEDS_STEP_KEY.groupProposal && part === NEEDS_PART.write) {
		const k = game.groups.filter(({ tableId }) => game.sent?.[tableId]).length;

		return t('needs.status.proposals', { k, n: game.groups.length });
	}
	if (key === NEEDS_STEP_KEY.compare) {
		if (part === NEEDS_PART.dealing) {
			return t(hasFailedWork(game) ? 'needs.compare.too_few' : 'needs.compare.dealing');
		}
		const { dealt, done } = counts?.comparing ?? { dealt: '…', done: '…' };

		return t('needs.status.compared', { k: done, n: dealt });
	}

	return key === NEEDS_STEP_KEY.results && !game.results && !hasFailedWork(game)
		? t('needs.results.computing')
		: null;
}

/** One line on the bar. `null` counts are not read yet and show as "…". */
export function statusText(game: ClassNeedsGame, counts: ClassCounts | null): string {
	const work =
		guidingText(game) ??
		writingGroupsText(game) ??
		needsText(game, counts) ??
		ratingText(game, counts) ??
		proposalsText(game, counts);
	if (work) return work;
	if (hasFailedWork(game)) return t('needs.bar.failed');
	if (!counts) return '…';
	const key = stepAt(game)?.key;
	const n = counts.joined;
	if (key === NEEDS_STEP_KEY.waiting) return t('needs.status.waiting', { n, k: counts.ready });
	if (key === NEEDS_STEP_KEY.side) return t('needs.status.side', { n, k: counts.chosen });
	if (key === NEEDS_STEP_KEY.tables) return t('needs.status.seated', { n, k: counts.seated });

	return t('needs.status.joined', { n });
}
