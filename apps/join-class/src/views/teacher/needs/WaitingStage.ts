import m from 'mithril';
import { classState } from '@/lib/classroom/classState';
import { namelessCount, rosterStudents } from '@/lib/classroom/consoleHelpers';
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
		// With names to show, the way in moves aside: forty of them fit a 1366×768 projector.
		const isNamed = classState.rosterLoaded && rosterStudents(classState.roster).length > 0;

		return m('.needs-waiting', { class: isNamed ? 'needs-waiting--named' : '' }, [
			m(JoinPanel, { joinUrl, code }),
			m('.needs-waiting__who', [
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
			]),
		]);
	},
};
