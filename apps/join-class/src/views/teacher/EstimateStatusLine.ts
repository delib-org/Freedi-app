import m from 'mithril';
import { impactEstimateSettingsOf } from '@freedi/shared-types';
import { listPacks } from '@freedi/simulation-model';
import { t } from '@/lib/i18n';
import { getMainStatement } from '@/lib/store';
import { packLabel } from './ConsoleEstimateSettings';
import { requestSettingsOpen } from './ConsoleSettings';
import { openDisclosure } from './Disclosure';
import { LESSON_MORE_ID } from './LessonMore';

/**
 * The read-only status line above "מה כתבו" while the lesson's impact estimate
 * is on (docs/ia/join-class-impact-estimate.md 8): "הערכת השפעה פועלת · <pack>"
 * and "שינוי", which opens the settings popover on the estimate group. The
 * controls live in the popover only; with the feature off the line is not drawn.
 */

function openEstimateSettings(): void {
	// Open "More" only after this click has bubbled: its outside-click rule would close it again.
	window.setTimeout(() => {
		openDisclosure(LESSON_MORE_ID);
		requestSettingsOpen('estimate');
	}, 0);
}

export const EstimateStatusLine: m.Component = {
	view() {
		const settings = impactEstimateSettingsOf(getMainStatement());
		if (!settings.enabled) return null;

		return m('p.estimate-status', { 'data-testid': 'estimate-status' }, [
			m(
				'span.estimate-status__text',
				t('console.estimate.status', { pack: packLabel(settings.packId, listPacks()) }),
			),
			m(
				'button.btn.btn--text.btn--small.estimate-status__change',
				{ type: 'button', 'data-testid': 'estimate-status-change', onclick: openEstimateSettings },
				t('console.question_change'),
			),
		]);
	},
};
