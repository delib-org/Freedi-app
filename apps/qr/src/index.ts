import './styles/main.scss';
import { countAppOpen } from '../../../packages/shared-utils/src/countAppOpen';
import { qrPngDataUrl, qrSvg, normalizeInput } from './lib/qr';
import { LANGS, LANG_NAMES, detectLang, dirFor, saveLang, stringsFor, type Lang } from './lib/i18n';

const TOAST_MS = 2000;

function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className: string,
	text?: string,
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);

	node.className = className;
	if (text !== undefined) node.textContent = text;

	return node;
}

function download(href: string, filename: string): void {
	const a = document.createElement('a');

	a.href = href;
	a.download = filename;
	a.click();
}

function mount(root: HTMLElement): void {
	let lang: Lang = detectLang();
	let current: string | null = null;
	let renderToken = 0;
	let toastTimer: number | undefined;

	const langSelect = el('select', 'qr__lang');
	langSelect.setAttribute('aria-label', 'Language / שפה');
	for (const code of LANGS) {
		const option = new Option(LANG_NAMES[code], code);

		langSelect.append(option);
	}

	const logo = el('img', 'qr__logo');

	logo.src = '/logo.webp';
	logo.alt = 'WizCol';
	logo.width = 640;
	logo.height = 399;

	const title = el('h1', 'qr__title');
	const subtitle = el('p', 'qr__subtitle');
	const label = el('label', 'qr__label');
	const input = el('input', 'qr__input');

	input.id = 'qr-input';
	input.type = 'text';
	input.inputMode = 'url';
	input.autocomplete = 'off';
	input.spellcheck = false;
	input.setAttribute('autocapitalize', 'off');
	label.htmlFor = input.id;
	input.dir = 'ltr';

	const clearBtn = el('button', 'qr__clear');

	clearBtn.type = 'button';
	clearBtn.hidden = true;

	const field = el('div', 'qr__field');

	field.append(input, clearBtn);

	const stage = el('div', 'qr__stage');
	const placeholder = el('p', 'qr__empty');
	const code = el('div', 'qr__code');

	code.hidden = true;
	code.setAttribute('role', 'img');
	stage.append(placeholder, code);

	const error = el('p', 'qr__error');

	error.setAttribute('role', 'alert');
	error.hidden = true;

	const pngBtn = el('button', 'qr__btn qr__btn--primary');
	const svgBtn = el('button', 'qr__btn');
	const copyBtn = el('button', 'qr__btn');
	const actions = el('div', 'qr__actions');

	for (const b of [pngBtn, svgBtn, copyBtn]) b.type = 'button';
	actions.append(pngBtn, svgBtn, copyBtn);
	actions.hidden = true;

	const toast = el('p', 'qr__toast');

	toast.setAttribute('role', 'status');

	const card = el('main', 'qr__card');

	card.append(title, subtitle, label, field, stage, error, actions, toast);
	root.append(langSelect, logo, card);

	function applyLang(): void {
		const s = stringsFor(lang);

		document.documentElement.lang = lang;
		document.documentElement.dir = dirFor(lang);
		document.title = s.title;
		langSelect.value = lang;
		title.textContent = s.title;
		subtitle.textContent = s.subtitle;
		label.textContent = s.label;
		input.placeholder = s.placeholder;
		clearBtn.textContent = '×';
		clearBtn.setAttribute('aria-label', s.clear);
		placeholder.textContent = s.empty;
		code.setAttribute('aria-label', s.qrAlt);
		pngBtn.textContent = s.downloadPng;
		svgBtn.textContent = s.downloadSvg;
		copyBtn.textContent = s.copy;
	}

	function showToast(message: string): void {
		toast.textContent = message;
		window.clearTimeout(toastTimer);
		toastTimer = window.setTimeout(() => {
			toast.textContent = '';
		}, TOAST_MS);
	}

	async function render(): Promise<void> {
		const token = ++renderToken;

		current = normalizeInput(input.value);
		clearBtn.hidden = input.value.length === 0;

		if (current === null) {
			code.hidden = true;
			actions.hidden = true;
			error.hidden = true;
			placeholder.hidden = false;
			code.innerHTML = '';

			return;
		}

		try {
			const svg = await qrSvg(current);

			if (token !== renderToken) return;
			code.innerHTML = svg;
			code.hidden = false;
			actions.hidden = false;
			placeholder.hidden = true;
			error.hidden = true;
		} catch (err) {
			if (token !== renderToken) return;
			console.error('qr.render failed', { length: current.length, err });
			code.hidden = true;
			actions.hidden = true;
			placeholder.hidden = true;
			error.textContent = stringsFor(lang).tooLong;
			error.hidden = false;
		}
	}

	async function copyImage(): Promise<void> {
		if (current === null) return;
		const s = stringsFor(lang);

		try {
			const blob = await (await fetch(await qrPngDataUrl(current))).blob();

			await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
			showToast(s.copied);
		} catch (err) {
			console.error('qr.copy failed', err);
			showToast(s.copyFailed);
		}
	}

	input.addEventListener('input', () => void render());
	clearBtn.addEventListener('click', () => {
		input.value = '';
		void render();
		input.focus();
	});
	langSelect.addEventListener('change', () => {
		lang = langSelect.value as Lang;
		saveLang(lang);
		applyLang();
		void render();
	});
	pngBtn.addEventListener('click', () => {
		if (current === null) return;
		void qrPngDataUrl(current).then((url) => download(url, 'qr-code.png'));
	});
	svgBtn.addEventListener('click', () => {
		if (current === null) return;
		void qrSvg(current).then((svg) => {
			const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));

			download(url, 'qr-code.svg');
			URL.revokeObjectURL(url);
		});
	});
	copyBtn.addEventListener('click', () => void copyImage());

	applyLang();
	input.focus();
}

const root = document.getElementById('app');

if (root) mount(root);

countAppOpen('qr');
