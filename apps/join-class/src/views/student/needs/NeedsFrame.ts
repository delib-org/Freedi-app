import m from 'mithril';
import type { ClassNeedsGame } from '@freedi/shared-types';
import '@/styles/student-frame.scss';
import '@/styles/needs/student.scss';
import { ClockBadge } from '@/components/needs/ClockBadge';
import { LanguageButton } from '@/components/LanguageButton';
import { stepProgress } from '@/components/StudentFrame';
import { classState } from '@/lib/classroom/classState';
import { isLanguageForced, t } from '@/lib/i18n';
import { SLOW_AFTER_MS, needsStore } from '@/lib/needs/gameListeners';
import { progressOf, stepAt, stepNameKey } from '@/lib/needs/gameState';
import { getCustomDisplayName } from '@/lib/store';

/**
 * The phone frame of a needs game: step name, "step n of 9", the clock and the student's
 * badge. It draws from the last known game doc, so it never waits for the network, and it
 * says so when the network is slow or gone. The clock runs in every state.
 */

export interface NeedsFrameAttrs {
	game: ClassNeedsGame | null;
	instruction?: string;
	/** What the student does here: a button, or a line that says it is done. */
	action?: m.Children;
}

function networkKey(): string | null {
	if (navigator.onLine === false) return 'needs.net.offline';
	const waited = Date.now() - needsStore.waitingSince;

	return !needsStore.live && waited >= SLOW_AFTER_MS ? 'needs.net.slow' : null;
}

function networkLine(): m.Children {
	const key = networkKey();

	return key ? m('p.needs-net', { role: 'status', 'data-testid': 'needs-net' }, t(key)) : null;
}

function myName(): string | null {
	return classState.mySubscription?.user?.displayName?.trim() || getCustomDisplayName();
}

export const NeedsFrame: m.Component<NeedsFrameAttrs> = {
	view({ attrs, children }) {
		const { game, instruction, action } = attrs;
		const step = game ? stepAt(game) : null;
		const name = myName();
		const showLanguage = !isLanguageForced();

		return m('section.frame.needs-frame', [
			m('header.frame__header', { class: showLanguage ? 'frame__header--with-language' : '' }, [
				m('h2.frame__stage', t(step ? stepNameKey(step.key) : 'needs.kind_name')),
				game ? stepProgress(progressOf(game)) : null,
				showLanguage ? m('.frame__language', m(LanguageButton)) : null,
			]),
			m('.needs-frame__status', [
				game ? m(ClockBadge, { clock: game.clock, bar: true, announce: true }) : null,
				name ? m('span.needs-badge', { dir: 'auto' }, name) : null,
			]),
			networkLine(),
			m('main.frame__content', [
				instruction ? m('h1.frame__instruction', { tabindex: -1, dir: 'auto' }, instruction) : null,
				children,
			]),
			action ? m('footer.frame__action', action) : null,
		]);
	},
};
