import m from 'mithril';
import type { LessonStatus } from '@freedi/shared-types';
import {
	enterFullscreen,
	exitFullscreen,
	fullscreenSupported,
	isFullscreen,
} from '@/lib/fullscreen';
import { t } from '@/lib/i18n';
import { askConfirm } from '../ConfirmDialog';
import { icon } from '../ConsoleIcon';
import { changeLessonStatus } from '../consoleActions';
import { Disclosure } from '../Disclosure';

/** What the teacher needs now and then: the large code, full screen, pausing and ending the game. */

export interface MoreMenuAttrs {
	mainId: string;
	status: LessonStatus;
	onShowQr: () => void;
}

export function askToEnd(mainId: string): void {
	askConfirm({
		title: t('console.end_confirm'),
		body: t('needs.end.body'),
		yesLabel: t('needs.bar.finish'),
		destructive: false,
		run: () => void changeLessonStatus(mainId, 'end'),
	});
}

function toggleFullscreen(): void {
	void (isFullscreen() ? exitFullscreen() : enterFullscreen());
}

export const MoreMenu: m.Component<MoreMenuAttrs> = {
	view({ attrs: { mainId, status, onShowQr } }) {
		const paused = status === 'paused';
		const ended = status === 'ended';
		const item = (label: string, run: () => void, close: () => void): m.Vnode =>
			m(
				'button.needs-button.needs-more__item',
				{
					type: 'button',
					onclick: () => {
						close();
						run();
					},
				},
				label,
			);

		return m(
			'.needs-more',
			m(Disclosure, {
				id: 'needs-more',
				label: t('needs.bar.more'),
				panelLabel: t('needs.bar.more'),
				testId: 'needs-more',
				align: 'end',
				content: (close) => [
					ended ? null : item(t('needs.more.qr'), onShowQr, close),
					fullscreenSupported()
						? item(
								t(isFullscreen() ? 'projector.fullscreen_exit' : 'projector.fullscreen'),
								toggleFullscreen,
								close,
							)
						: null,
					ended
						? null
						: item(
								t(paused ? 'console.resume' : 'console.pause'),
								() => void changeLessonStatus(mainId, paused ? 'resume' : 'pause'),
								close,
							),
					ended ? null : item(t('needs.bar.finish'), () => askToEnd(mainId), close),
					m('a.needs-button.needs-more__item', { href: '/t', oncreate: undefined }, [
						icon('home'),
						m('span', t('needs.more.home')),
					]),
				],
			}),
		);
	},
};
