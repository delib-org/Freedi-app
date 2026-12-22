import m from 'mithril';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { ClockBadge } from '@/components/needs/ClockBadge';
import { t } from '@/lib/i18n';
import { ProjectorQr } from '../projector/ProjectorBand';

/** The class's stage: the step's name, its clock and the small code for those who come late. */

const LATE_QR_SIZE = 120;

export interface StageFrameAttrs {
	title: string;
	/** None while the class stands (paused, ended) or before the doc is read. */
	game?: ClassNeedsGame;
	/** The join address; the first step shows the large code itself. */
	lateUrl?: string;
	/** The large code with the class code is open. */
	largeQr?: boolean;
	/** Opens and closes the large code. */
	onQr?: () => void;
}

export const StageFrame: m.Component<StageFrameAttrs> = {
	view({ attrs: { title, game, lateUrl, largeQr = false, onQr }, children }) {
		return m('main.needs-stage', [
			m('header.needs-stage__header', [
				m('h1.needs-stage__title', { 'data-testid': 'needs-stage-title' }, title),
				game ? m(ClockBadge, { clock: game.clock }) : null,
				lateUrl
					? m(
							'button.needs-late',
							{
								type: 'button',
								'data-testid': 'needs-late',
								'aria-expanded': String(largeQr),
								'aria-label': t(largeQr ? 'needs.late.close' : 'needs.more.qr'),
								onclick: onQr,
							},
							[
								m(ProjectorQr, { url: lateUrl, size: LATE_QR_SIZE }),
								m('span.needs-late__text', t(largeQr ? 'needs.late.close' : 'needs.late.qr')),
							],
						)
					: null,
			]),
			m('.needs-stage__content', children),
		]);
	},
};
