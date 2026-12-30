import m from 'mithril';
import { t } from '@/lib/i18n';
import { isBeforeStart } from '@/lib/needs/gameState';
import { JoinPanel } from './JoinPanel';
import type { StageAttrs } from './stages';

/** Step 1 on the stage: how to get in, and how many are in. */
export const WaitingStage: m.Component<StageAttrs> = {
	view({ attrs }) {
		const { game, counts, joinUrl, code } = attrs;

		return [
			m(JoinPanel, { joinUrl, code }),
			m('p.needs-big', { 'data-testid': 'needs-joined' }, [
				m('bdi', String(counts?.joined ?? '…')),
				' ',
				t('needs.stage.students'),
			]),
			isBeforeStart(game) ? null : m('p.needs-line', { role: 'status' }, t('needs.wait.soon')),
		];
	},
};
