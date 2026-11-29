import m from 'mithril';
import { t } from '@/lib/i18n';
import { dismissInstall, getInstallMode, promptInstall } from '@/lib/installApp';

/**
 * The host's offer to install Tables on the phone or desktop: a button where
 * the browser can install by itself, a short hint on iPhone / iPad. Draws
 * nothing in an installed app, after "dismiss", or where neither works.
 */
export const InstallPrompt: m.Component = {
	view() {
		const mode = getInstallMode();

		if (mode === 'none') return null;

		return m('.install', { role: 'region', 'aria-label': t('tableAssignment.install.label') }, [
			mode === 'prompt'
				? m(
						'button.btn.btn--secondary.install__button',
						{ type: 'button', onclick: () => void promptInstall() },
						t('tableAssignment.install.button'),
					)
				: m('p.install__hint', t('tableAssignment.install.iosHint')),
			m(
				'button.btn.btn--text.install__dismiss',
				{ type: 'button', onclick: dismissInstall },
				t('tableAssignment.install.dismiss'),
			),
		]);
	},
};
