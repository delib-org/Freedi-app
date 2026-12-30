import m from 'mithril';
import { classState } from '@/lib/classroom/classState';
import { namelessCount } from '@/lib/classroom/consoleHelpers';
import { t } from '@/lib/i18n';
import { isBeforeStart } from '@/lib/needs/gameState';
import { JoinPanel } from './JoinPanel';
import { StudentNames } from './studentNames';
import type { StageAttrs } from './stages';

/** Step 1 on the stage: how to get in, how many are in, and who. */
export const WaitingStage: m.Component<StageAttrs> = {
	view({ attrs }) {
		const { game, counts, joinUrl, code } = attrs;

		const nameless = namelessCount(classState.roster);

		return [
			m(JoinPanel, { joinUrl, code }),
			m('p.needs-big', { 'data-testid': 'needs-joined' }, [
				m('bdi', String(counts?.joined ?? '…')),
				' ',
				t('needs.stage.students'),
			]),
			nameless > 0
				? m(
						'p.needs-line',
						{ 'data-testid': 'needs-nameless' },
						t('needs.waiting.nameless', { n: nameless }),
					)
				: null,
			m(StudentNames, { mainId: game.mainId }),
			isBeforeStart(game) ? null : m('p.needs-line', { role: 'status' }, t('needs.wait.soon')),
		];
	},
};
