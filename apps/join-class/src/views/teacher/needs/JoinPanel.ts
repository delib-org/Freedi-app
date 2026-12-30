import m from 'mithril';
import { t } from '@/lib/i18n';
import { ProjectorQr, QR_WAITING_SIZE } from '../projector/ProjectorBand';
import type { StageAttrs } from './stages';

/** How the class gets in: the code to scan, the address and the digits to type. */

const CODE_GROUP = 3;
/** What a student types: short, and it leads to this site. */
const CLASS_ADDRESS = 'class.wizcol.com';

function codeDigits(code: string): m.Vnode {
	return m('.needs-code', { role: 'img', 'aria-label': code, dir: 'ltr' }, [
		m(
			'span.needs-code__group',
			[...code.slice(0, CODE_GROUP)].map((digit) => m('span', digit)),
		),
		m(
			'span.needs-code__group',
			[...code.slice(CODE_GROUP)].map((digit) => m('span', digit)),
		),
	]);
}

export interface JoinPanelAttrs extends Pick<StageAttrs, 'joinUrl' | 'code'> {
	/** Opened over a later step: the code to scan takes the stage. */
	large?: boolean;
}

export const JoinPanel: m.Component<JoinPanelAttrs> = {
	view({ attrs: { joinUrl, code, large } }) {
		return m(
			'.needs-join',
			{ class: large ? 'needs-join--large' : '', 'data-testid': 'needs-join' },
			[
				m(ProjectorQr, { url: joinUrl, size: QR_WAITING_SIZE }),
				m('.needs-join__code', [
					code
						? [
								m('p.needs-join__address', [
									t('needs.join.address'),
									' ',
									m('bdi', { dir: 'ltr' }, CLASS_ADDRESS),
								]),
								codeDigits(code),
							]
						: null,
					m('p.needs-join__how', t('needs.stage.own_phone')),
				]),
			],
		);
	},
};
