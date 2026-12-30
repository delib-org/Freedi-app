import m from 'mithril';
import '@/styles/needs/check.scss';
import { t } from '@/lib/i18n';
import { ProjectorQr, QR_WAITING_SIZE } from '../projector/ProjectorBand';
import { Sheet, sheetClose, sheetTitle } from './Sheet';

/** The code that opens the private page on the teacher's own phone, where only she reads it. */

const TITLE_ID = 'needs-phone-qr-title';

export const privatePageUrl = (mainId: string): string =>
	`${window.location.origin}/t/${mainId}?view=texts`;

export interface PhoneQrSheetAttrs {
	mainId: string;
	open: boolean;
	onClose: () => void;
}

export const PhoneQrSheet: m.Component<PhoneQrSheetAttrs> = {
	view({ attrs: { mainId, open, onClose } }) {
		return m(
			Sheet,
			{ open, titleId: TITLE_ID, testId: 'needs-phone-qr', onClose },
			// Drawn only while open: the code is made when she asks for it.
			open
				? [
						sheetTitle(TITLE_ID, t('needs.private.on_phone')),
						m(
							'.needs-phone-qr',
							m(ProjectorQr, { url: privatePageUrl(mainId), size: QR_WAITING_SIZE }),
						),
						sheetClose(onClose),
					]
				: null,
		);
	},
};

/** The button on the private page, with its code. */
export const PhoneQr: m.Component<{ mainId: string }, { open: boolean }> = {
	oninit({ state }) {
		state.open = false;
	},
	view({ attrs: { mainId }, state }) {
		return m('.needs-check-phone', [
			m(
				'button.needs-button.needs-check__button',
				{ type: 'button', 'data-testid': 'phone-qr', onclick: () => void (state.open = true) },
				t('needs.private.on_phone'),
			),
			m(PhoneQrSheet, { mainId, open: state.open, onClose: () => void (state.open = false) }),
		]);
	},
};
