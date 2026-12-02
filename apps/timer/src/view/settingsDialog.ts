/** Settings: gong volume and language. Opened from the gear on the Set screen only. */

import { LANGS, LANG_NAMES, type Lang, type Strings } from '../lib/i18n';
import { ICONS, button, el, icon } from './dom';

const PERCENT = 100;

export interface SettingsHandlers {
	onVolumeChange(volume: number): void;
	onVolumeCommit(volume: number): void;
	onLangChange(lang: Lang): void;
}

export interface SettingsDialog {
	root: HTMLDialogElement;
	open(): void;
	render(strings: Strings, lang: Lang, volume: number): void;
}

export function createSettingsDialog(handlers: SettingsHandlers): SettingsDialog {
	const root = el('dialog', 'settings');
	const title = el('h2', 'settings__title');
	const closeBtn = button('settings__close');

	closeBtn.append(icon(ICONS.close));
	closeBtn.addEventListener('click', () => root.close());

	const volumeLabel = el('label', 'settings__label');
	const volumeRow = el('div', 'settings__row');
	const volume = el('input', 'settings__range');
	const volumeValue = el('output', 'settings__value');

	volume.id = 'gong-volume';
	volume.type = 'range';
	volume.min = '0';
	volume.max = String(PERCENT);
	volume.step = '5';
	volumeLabel.htmlFor = volume.id;
	volumeRow.append(volume, volumeValue);

	const readVolume = (): number => Number(volume.value) / PERCENT;
	const paintVolume = (): void => {
		volumeValue.textContent = `${volume.value}%`;
		volume.style.setProperty('--fill', `${volume.value}%`);
	};

	volume.addEventListener('input', () => {
		paintVolume();
		handlers.onVolumeChange(readVolume());
	});
	// On release, play the gong at the new volume so the setter hears it.
	volume.addEventListener('change', () => handlers.onVolumeCommit(readVolume()));

	const langLabel = el('label', 'settings__label');
	const langSelect = el('select', 'settings__select');

	langSelect.id = 'timer-lang';
	langLabel.htmlFor = langSelect.id;
	for (const code of LANGS) langSelect.append(new Option(LANG_NAMES[code], code));
	langSelect.addEventListener('change', () => handlers.onLangChange(langSelect.value as Lang));

	const header = el('div', 'settings__header');

	header.append(title, closeBtn);
	root.append(header, volumeLabel, volumeRow, langLabel, langSelect);
	root.addEventListener('click', (event) => {
		// A tap on the backdrop closes it.
		if (event.target === root) root.close();
	});

	return {
		root,
		open: () => root.showModal(),
		render(strings, lang, vol) {
			title.textContent = strings.settings;
			closeBtn.setAttribute('aria-label', strings.close);
			volumeLabel.textContent = strings.gongVolume;
			langLabel.textContent = strings.language;
			volume.value = String(Math.round(vol * PERCENT));
			langSelect.value = lang;
			paintVolume();
		},
	};
}
