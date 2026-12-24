/** The once-per-device sheet that offers to install the Timer. */

import type { InstallOffer } from '../logic/installOffer';
import type { Strings } from '../lib/i18n';
import { ICONS, button, el, icon } from './dom';

export interface InstallSheetHandlers {
	onInstall(): void;
	/** Fires once whenever the sheet closes: by a button, the backdrop or Escape. */
	onClosed(): void;
}

export interface InstallSheet {
	root: HTMLDialogElement;
	open(offer: Exclude<InstallOffer, 'none'>, strings: Strings): void;
}

export function createInstallSheet(handlers: InstallSheetHandlers): InstallSheet {
	const root = el('dialog', 'install');
	const logo = el('img', 'install__logo');
	const title = el('h2', 'install__title');
	const body = el('p', 'install__body');
	const steps = el('p', 'install__steps');
	const actions = el('div', 'install__actions');
	const installBtn = button('install__primary');
	const laterBtn = button('install__later');
	const closeBtn = button('install__close');

	logo.src = '/icons/apple-touch-icon.png';
	logo.alt = '';
	closeBtn.append(icon(ICONS.close));
	actions.append(installBtn, laterBtn);
	root.append(closeBtn, logo, title, body, steps, actions);

	installBtn.addEventListener('click', () => {
		handlers.onInstall();
		root.close();
	});
	laterBtn.addEventListener('click', () => root.close());
	closeBtn.addEventListener('click', () => root.close());
	root.addEventListener('click', (event) => {
		// A tap on the backdrop closes it.
		if (event.target === root) root.close();
	});
	root.addEventListener('close', handlers.onClosed);

	return {
		root,
		open(offer, strings) {
			title.textContent = strings.installTitle;
			body.textContent = strings.installBody;
			steps.textContent = strings.installIosSteps;
			installBtn.textContent = strings.installButton;
			laterBtn.textContent = offer === 'ios-hint' ? strings.close : strings.installNotNow;
			closeBtn.setAttribute('aria-label', strings.close);
			// iPhone has no install dialog: the steps replace the button.
			steps.hidden = offer !== 'ios-hint';
			installBtn.hidden = offer !== 'prompt';
			root.showModal();
			// Focus the answer, not the corner close button.
			(offer === 'prompt' ? installBtn : laterBtn).focus();
		},
	};
}
