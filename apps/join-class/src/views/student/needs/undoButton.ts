import m from 'mithril';
import '@/styles/needs/pill.scss';
import { t } from '@/lib/i18n';

/** One step back in the text box beside it. */
export const undoButton = (isDisabled: boolean, onclick: () => void): m.Vnode =>
	m(
		'button.needs-pill',
		{ type: 'button', 'data-testid': 'undo', disabled: isDisabled, onclick },
		t('needs.undo'),
	);

/** The box was changed by the keyboard's own undo or redo, not by typing. */
export const isNativeHistory = (event: Event): boolean =>
	(event as InputEvent).inputType?.startsWith('history') ?? false;
