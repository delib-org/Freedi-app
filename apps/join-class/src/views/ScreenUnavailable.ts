import m from 'mithril';
import { appVersionState, checkAppVersion, refreshApp } from '@/lib/appVersion';
import { t } from '@/lib/i18n';

/**
 * What a route shows when its code did not arrive: offline, or a file name from before a release.
 * It says which of the two it is. The refresh goes past the app's own worker, whose old page would
 * name the same missing files, and stays on the address that was asked for.
 */
export const ScreenUnavailable: m.Component = {
	oninit() {
		void checkAppVersion({ now: true });
	},

	view() {
		const { outdated, refresh } = appVersionState;
		const isBusy = refresh === 'refreshing';
		const isNewVersion = outdated && refresh !== 'offline';
		const action = isNewVersion ? 'app.refresh' : 'entry.retry';

		return m('main.door', [
			m(
				'h1.door__title',
				{ role: 'alert' },
				t(isNewVersion ? 'app.update' : 'lesson.code.offline'),
			),
			m(
				'button.btn.btn--primary.door__enter',
				{ type: 'button', disabled: isBusy, onclick: () => void refreshApp() },
				t(isBusy ? 'app.refreshing' : action),
			),
		]);
	},
};
