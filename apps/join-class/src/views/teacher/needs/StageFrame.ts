import m from 'mithril';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { ClockBadge } from '@/components/needs/ClockBadge';
import { t } from '@/lib/i18n';
import { ProjectorQr } from '../projector/ProjectorBand';

/** The class's stage: the question the class solves, the step's name, its clock and the small code for those who come late. */

const LATE_QR_SIZE = 120;
/** A question of more characters is drawn smaller, so the step keeps its room. */
const LONG_CHALLENGE = 60;

export interface StageFrameAttrs {
	/** The step's name. */
	title: string;
	/** The question the class solves, when the stage does not show it by itself. */
	challenge?: string;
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
	view({ attrs: { title, challenge, game, lateUrl, largeQr = false, onQr }, children }) {
		return m('main.needs-stage', [
			m('header.needs-stage__header', [
				challenge
					? m('.needs-stage__titles', [
							m('p.needs-stage__step', { 'data-testid': 'needs-stage-title' }, title),
							m(
								'h1.needs-stage__title',
								{
									dir: 'auto',
									class: challenge.length > LONG_CHALLENGE ? 'needs-stage__title--long' : '',
									'data-testid': 'needs-stage-challenge',
								},
								challenge,
							),
						])
					: m('h1.needs-stage__title', { 'data-testid': 'needs-stage-title' }, title),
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
