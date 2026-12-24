import m from 'mithril';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { ClockBadge } from '@/components/needs/ClockBadge';
import { t } from '@/lib/i18n';
import { clockButtonOf } from '@/lib/needs/teacherMoves';
import { iconLabel } from '../ConsoleIcon';
import { isPressingClock, pressClock } from './gameActions';

/** The bar's clock with its two buttons. In a part with no time there is nothing here to press. */
export const ClockControls: m.Component<{ game: ClassNeedsGame }> = {
	view({ attrs: { game } }) {
		const button = clockButtonOf(game);
		if (!button) return null;
		const stop = button === 'stop';
		const busy = isPressingClock();

		return m('.needs-bar__clock', [
			m(ClockBadge, { clock: game.clock, announce: true }),
			m(
				'button.needs-button',
				{
					type: 'button',
					'data-testid': 'needs-clock-toggle',
					disabled: busy,
					onclick: () => void pressClock(game.mainId, stop ? 'stopClock' : 'runClock'),
				},
				iconLabel(stop ? 'pause' : 'play', t(stop ? 'needs.clock.stop' : 'needs.clock.run')),
			),
			m(
				'button.needs-button',
				{
					type: 'button',
					'data-testid': 'needs-clock-add',
					disabled: busy,
					onclick: () => void pressClock(game.mainId, 'addMinute'),
				},
				t('needs.clock.add'),
			),
		]);
	},
};
