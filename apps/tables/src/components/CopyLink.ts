import m from 'mithril';
import { logError } from '@freedi/shared-utils';
import { t } from '@/lib/i18n';

const COPIED_RESET_MS = 2_000;

export interface CopyTextAttrs {
	text: string;
	labelKey: string;
	copiedKey: string;
	failedKey: string;
	operation: string;
}

/** Copies a piece of text to the clipboard; says so when the browser refuses. */
export const CopyText: m.ClosureComponent<CopyTextAttrs> = () => {
	let copied = false;
	let copyFailed = false;

	async function copy(text: string, operation: string): Promise<void> {
		copyFailed = false;

		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => {
				copied = false;
				m.redraw();
			}, COPIED_RESET_MS);
		} catch (error) {
			logError(error, { operation });
			copyFailed = true;
		}
		m.redraw();
	}

	return {
		view({ attrs }) {
			return [
				m(
					'button.btn.btn--outline',
					{ type: 'button', onclick: () => void copy(attrs.text, attrs.operation) },
					t(copied ? attrs.copiedKey : attrs.labelKey),
				),
				copyFailed ? m('p.notice.notice--error', { role: 'alert' }, t(attrs.failedKey)) : null,
			];
		},
	};
};

export interface CopyLinkAttrs {
	url: string;
}

/** Copies the participant link. */
export const CopyLink: m.Component<CopyLinkAttrs> = {
	view({ attrs }) {
		return m(CopyText, {
			text: attrs.url,
			labelKey: 'tableAssignment.link.copy',
			copiedKey: 'tableAssignment.link.copied',
			failedKey: 'tableAssignment.link.copyFailed',
			operation: 'tables.copyLink.copy',
		});
	},
};
