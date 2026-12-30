import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassNeedsRatingStage } from '@freedi/shared-types';
import '@/styles/needs/class-needs.scss';
import '@/styles/needs/class-results.scss';
import { t } from '@/lib/i18n';
import { hasFailedWork, partAt } from '@/lib/needs/gameState';
import { stageCounts, watchStageCounts } from '@/lib/needs/stageCounts';
import { groupProposals } from '@/lib/needs/groupProposals';
import { countLine, improvingCounts, ratedLine } from '@/lib/needs/teacherProposals';
import { isTeacherReading } from '@/lib/needs/teacherCheck';
import { CheckStage, newVersions } from './CheckStage';
import { groupButtons, meter, proposalLines } from './ProposalStage';
import { StillWorking } from './StillWorking';
import type { StageAttrs } from './stages';
import { waitedStudents } from './waitedStudents';

/**
 * Step 8 on the stage (T8, T8i): that the class rates and who has not yet, then that the groups
 * improve. Numbers and names only: never a text, a score or how the faces split.
 */

/** Who is expected to rate and did not finish their first set, in the roster's order. */
function waitedFor({ studentUids, doneUids }: ClassNeedsRatingStage): m.Children {
	const expected = new Set(studentUids);
	const done = new Set(doneUids);
	const waited = waitedStudents((uid) => expected.has(uid) && !done.has(uid));
	if (!waited) return null;

	return m(
		'.needs-waited__rated',
		{ 'data-testid': waited.length > 0 ? 'stage-not-rated' : 'stage-all-rated' },
		m(StillWorking, { waited, doneKey: 'needs.stage.all_rated' }),
	);
}

function sameFace({ sameFace: k }: ClassNeedsRatingStage): m.Children {
	const line = countLine('needs.stage.same_face', k);

	return line
		? m('p.needs-line', { 'data-testid': 'stage-same-face' }, t(line.key, { k: line.k }))
		: null;
}

function ratingStage(rating: ClassNeedsRatingStage | null): m.Children {
	const rated = ratedLine(rating);
	const share =
		rating && rating.studentUids.length > 0
			? rating.doneUids.length / rating.studentUids.length
			: 0;

	return [
		m('p.needs-question', t('needs.rate.question')),
		m('p.needs-line', t('needs.stage.rate_how')),
		m('.needs-goal', [
			m(
				'p.needs-goal__verdict',
				{ role: 'status', 'data-testid': 'stage-rated' },
				t(rated.key, rated.params),
			),
			meter(share),
		]),
		rating ? waitedFor(rating) : null,
		rating ? sameFace(rating) : null,
	];
}

function improveStage(game: ClassNeedsGame, onGroup: StageAttrs['onGroup']): m.Children {
	const all = groupProposals.all;
	const { sentNew, groups } = all ? improvingCounts(game, all) : { sentNew: null, groups: null };

	return [
		m('p.needs-question.needs-question--small', t('needs.stage.improve_how')),
		m('.needs-goal', [
			m(
				'p.needs-goal__verdict',
				{ role: 'status', 'data-testid': 'stage-improved' },
				t('needs.status.improved', { k: sentNew ?? '…', n: groups ?? '…' }),
			),
			meter(sentNew !== null && groups ? sentNew / groups : 0),
			proposalLines(game),
		]),
		groupButtons(game, onGroup),
	];
}

interface RateState {
	stop: () => void;
}

/** Asks the server for the rating's numbers while the step is on the stage. */
export const RateStage: m.Component<StageAttrs, RateState> = {
	oninit({ attrs, state }) {
		state.stop = watchStageCounts(attrs.game.mainId);
	},
	onremove({ state }) {
		state.stop();
	},
	view({ attrs: { game, onGroup } }) {
		const part = partAt(game)?.key;
		const { rating } = stageCounts;
		if (isTeacherReading(game)) return m(CheckStage, { game });
		const isChecked = part === NEEDS_PART.gather || part === NEEDS_PART.teacherRead;
		if (isChecked && !hasFailedWork(game)) {
			return m(
				'p.needs-big',
				{ role: 'status', 'data-testid': 'stage-check' },
				t('needs.check.wait'),
			);
		}
		if (hasFailedWork(game) || part === NEEDS_PART.dealing) {
			return m(
				'p.needs-big',
				{ role: 'status', 'data-testid': 'stage-dealing' },
				t(hasFailedWork(game) ? 'needs.rate.too_few' : 'needs.compare.dealing'),
			);
		}

		const stage = part === NEEDS_PART.improve ? improveStage(game, onGroup) : ratingStage(rating);

		// New versions she has not decided on, one press away.
		return [newVersions(game), stage];
	},
};
