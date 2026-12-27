import m from 'mithril';
import '@/styles/app-version.scss';
import { APP_VERSION, appVersionState, refreshApp } from '@/lib/appVersion';
import { t } from '@/lib/i18n';

/** "A new version is out" and the button that brings it. Nothing while this screen is up to date. */

export interface UpdateLineAttrs {
	/** In the control bar of a game on the big screen, drawn as the bar's own buttons. */
	bar?: boolean;
}

export const UpdateLine: m.Component<UpdateLineAttrs> = {
	view({ attrs: { bar = false } }) {
		if (!appVersionState.outdated) return null;
		const { refresh } = appVersionState;
		const isBusy = refresh === 'refreshing';

		return m(
			'.update-line',
			{ class: bar ? 'update-line--bar' : '', role: 'status', 'data-testid': 'update-line' },
			[
				m(
					'span.update-line__text',
					t(refresh === 'offline' ? 'lesson.code.offline' : 'app.update'),
				),
				m(
					bar ? 'button.needs-button' : 'button.btn.btn--secondary.update-line__button',
					{
						type: 'button',
						'data-testid': 'update-refresh',
						disabled: isBusy,
						onclick: () => void refreshApp(),
					},
					t(isBusy ? 'app.refreshing' : 'app.refresh'),
				),
			],
		);
	},
};

/** The release this screen runs, in small: the same number on a phone and at the teacher's. */
export const VersionLabel: m.Component = {
	view: () =>
		m('p.version-label', { 'data-testid': 'app-version' }, [
			`${t('app.version')} `,
			m('bdi', { dir: 'ltr' }, APP_VERSION),
		]),
};
