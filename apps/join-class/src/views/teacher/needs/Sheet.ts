import m from 'mithril';
import '@/styles/needs/groups.scss';
import { t } from '@/lib/i18n';

/** A card over the stage. A native <dialog>: the focus stays in it, Escape closes it and returns the focus. */

export interface SheetAttrs {
	open: boolean;
	titleId: string;
	testId: string;
	onClose: () => void;
}

export const sheetTitle = (id: string, text: string): m.Vnode =>
	m('h2.needs-sheet__title', { id, tabindex: -1, autofocus: true, dir: 'auto' }, text);

export const sheetClose = (onClose: () => void): m.Vnode =>
	m(
		'button.needs-button',
		{ type: 'button', 'data-testid': 'needs-sheet-close', onclick: onClose },
		t('needs.peek.close'),
	);

function follow(dom: Element, open: boolean): void {
	const dialog = dom as HTMLDialogElement;
	if (open && !dialog.open) dialog.showModal();
	else if (!open && dialog.open) dialog.close();
}

export const Sheet: m.Component<SheetAttrs> = {
	oncreate({ dom, attrs }) {
		follow(dom, attrs.open);
	},
	onupdate({ dom, attrs }) {
		follow(dom, attrs.open);
	},
	view({ attrs: { open, titleId, testId, onClose }, children }) {
		return m(
			'dialog.needs-sheet',
			{
				'aria-labelledby': titleId,
				'data-testid': testId,
				oncancel: (event: Event) => {
					event.preventDefault();
					onClose();
				},
				// A press on the dimmed stage around the sheet.
				onclick: (event: Event) => {
					if (event.target === event.currentTarget) onClose();
				},
			},
			open ? m('.needs-sheet__body', children) : null,
		);
	},
};
