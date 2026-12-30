import m from 'mithril';
import { t } from '@/lib/i18n';
import { isBeforeStart } from '@/lib/needs/gameState';
import { teacherChecks } from '@/lib/needs/teacherCheck';
import { NeedsFrame } from '../NeedsFrame';
import { isGameLoaded, loadProgress } from '../prefetch';
import type { NeedsStepAttrs } from '../stepScreen';

/** Step 1 (S1): wait, while the phone brings the rest of the game and says when it is ready. */

function line(attrs: NeedsStepAttrs): string {
	if (!isBeforeStart(attrs.game)) return t('needs.wait.soon');

	return t(isGameLoaded() ? 'needs.wait.ready' : 'needs.wait.preparing');
}

export const Waiting: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		return m(
			NeedsFrame,
			{ game: attrs.game },
			m('.needs-card', { 'data-testid': 'needs-waiting', 'data-ready': String(isGameLoaded()) }, [
				m('p.needs-card__title', { role: 'status' }, line(attrs)),
				isGameLoaded()
					? null
					: m('progress.needs-card__progress', {
							value: loadProgress().done,
							max: loadProgress().total,
							'aria-label': t('needs.wait.preparing'),
						}),
				teacherChecks(attrs.game)
					? m('p.needs-card__rule', { 'data-testid': 'away-rule' }, t('needs.away.rule'))
					: null,
			]),
		);
	},
};
