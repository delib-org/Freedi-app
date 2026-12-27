import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import '@/styles/needs/class-results.scss';
import { t } from '@/lib/i18n';
import { hasFailedWork, partAt } from '@/lib/needs/gameState';
import { stageCounts, watchStageCounts } from '@/lib/needs/stageCounts';
import { meter } from './ProposalStage';
import { StillWorking } from './StillWorking';
import type { StageAttrs } from './stages';
import { waitedStudents } from './waitedStudents';

/** Step 8 on the stage: what each student does alone, how many are done and who is not yet. */

/** Who has proposals and did not fill every need; nothing until the server says. */
function stillComparing(): m.Children {
	const uids = stageCounts.comparing?.waitingUids;
	if (!uids) return null;
	const waiting = new Set(uids);
	const waited = waitedStudents((uid) => waiting.has(uid));

	return waited ? m(StillWorking, { waited, doneKey: 'needs.stage.all_compared' }) : null;
}

interface CompareState {
	stop: () => void;
}

const ComparingStage: m.Component<{ game: ClassNeedsGame }, CompareState> = {
	oninit({ attrs, state }) {
		state.stop = watchStageCounts(attrs.game.mainId);
	},
	onremove({ state }) {
		state.stop();
	},
	view() {
		const { comparing } = stageCounts;
		const k = comparing?.done ?? '…';
		const n = comparing?.dealt ?? '…';

		return [
			m('p.needs-question', t('needs.compare.question')),
			m('p.needs-line', t('needs.stage.compare_how')),
			m('.needs-goal', [
				m(
					'p.needs-big',
					{ role: 'status', 'data-testid': 'stage-compared' },
					t('needs.status.compared', { k, n }),
				),
				meter(comparing && comparing.dealt > 0 ? comparing.done / comparing.dealt : 0),
			]),
			stillComparing(),
			m('p.needs-line', t('needs.stage.compare_fair')),
		];
	},
};

export const CompareStage: m.Component<StageAttrs> = {
	view({ attrs: { game } }) {
		if (partAt(game)?.key === NEEDS_PART.place) return [m(ComparingStage, { key: 'place', game })];
		const failed = hasFailedWork(game);

		return [
			m(
				'p.needs-big',
				{ key: 'wait', role: 'status', 'data-testid': 'stage-dealing' },
				t(failed ? 'needs.compare.too_few' : 'needs.compare.dealing'),
			),
		];
	},
};
