import m from 'mithril';
import { opensGroups } from '@freedi/shared-types';
import type { LessonStatus } from '@freedi/shared-types';
import {
	enterFullscreen,
	exitFullscreen,
	fullscreenSupported,
	isFullscreen,
} from '@/lib/fullscreen';
import { t } from '@/lib/i18n';
import { needsStore } from '@/lib/needs/gameListeners';
import { teacherChecks } from '@/lib/needs/teacherCheck';
import { askConfirm } from '../ConfirmDialog';
import { icon } from '../ConsoleIcon';
import { changeLessonStatus } from '../consoleActions';
import { Disclosure } from '../Disclosure';
import { ClassLanguage } from './ClassLanguage';
import { seatAgain } from './gameActions';
import { mixAgain } from './needsActions';
import { PhoneQrSheet } from './PhoneQr';

/** What the teacher needs now and then: the large code, full screen, pausing and ending the game. */

export interface MoreMenuAttrs {
	mainId: string;
	status: LessonStatus;
	language: string | undefined;
	onShowQr: () => void;
	/** The class stands at the step that divides it, so it may be divided again. */
	canSeatAgain: boolean;
	/** The class has needs of its own at this step, so new ones may be made. */
	canMixAgain: boolean;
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

function askToSeatAgain(mainId: string): void {
	const { game } = needsStore;
	const opened = game !== null && opensGroups(game.plan);
	askConfirm({
		title: t('needs.again.title'),
		body: t(opened ? 'needs.again.body_students' : 'needs.again.body'),
		yesLabel: t('needs.more.seat_again'),
		destructive: false,
		run: () => void seatAgain(mainId),
	});
}

/** The page has names on it, and the class may be looking at this screen. */
export function askToShowTexts(mainId: string): void {
	askConfirm({
		title: t('console.texts'),
		body: t('needs.texts.warning'),
		yesLabel: t('needs.texts.show'),
		destructive: false,
		run: () => m.route.set(`/t/${mainId}`, { view: 'texts' }),
	});
}

function askToMixAgain(mainId: string): void {
	askConfirm({
		title: t('needs.mix.confirm'),
		body: t('needs.mix.confirm_body'),
		yesLabel: t('needs.mix.again'),
		destructive: false,
		run: () => void mixAgain(mainId),
	});
}

function toggleFullscreen(): void {
	void (isFullscreen() ? exitFullscreen() : enterFullscreen());
}

interface MoreMenuState {
	/** The code that opens the private page on her phone is open. */
	phoneQr: boolean;
}

export const MoreMenu: m.Component<MoreMenuAttrs, MoreMenuState> = {
	oninit({ state }) {
		state.phoneQr = false;
	},
	view({ attrs: { mainId, status, language, onShowQr, canSeatAgain, canMixAgain }, state }) {
		const checks = needsStore.game !== null && teacherChecks(needsStore.game);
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
					canSeatAgain
						? item(t('needs.more.seat_again'), () => askToSeatAgain(mainId), close)
						: null,
					canMixAgain ? item(t('needs.mix.again'), () => askToMixAgain(mainId), close) : null,
					item(t('console.texts'), () => askToShowTexts(mainId), close),
					checks
						? item(t('needs.private.on_phone'), () => void (state.phoneQr = true), close)
						: null,
					ended ? null : m(ClassLanguage, { mainId, language }),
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
					m(m.route.Link, { href: '/t', class: 'needs-button needs-more__item' }, [
						icon('home'),
						m('span', t('needs.more.home')),
					]),
				],
			}),
			checks
				? m(PhoneQrSheet, {
						mainId,
						open: state.phoneQr,
						onClose: () => void (state.phoneQr = false),
					})
				: null,
		);
	},
};
