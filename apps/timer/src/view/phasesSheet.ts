/**
 * The full-screen Phases editor and, behind it, Share (QR and link).
 * Every edit is saved at once through `onChange`; there is no Save or Cancel.
 */

import QRCode from 'qrcode';
import { formatClock } from '../logic/clock';
import { MAX_PHASES, MAX_PHASE_NAME, cleanPhase, shareUrl, type Phase } from '../logic/phases';
import { stepTurnLength } from '../logic/turnLength';
import { fill, type Strings } from '../lib/i18n';
import { ICONS, button, el, icon } from './dom';
import { phaseLabel } from './phasePicker';

const SECOND_MS = 1000;
const QR_MARGIN_MODULES = 2;
const COPIED_MS = 2000;

/** The link as people read it: Hebrew and spaces instead of %D7%93 and +. Display only. */
function readableUrl(url: string): string {
	try {
		return decodeURIComponent(url.replace(/\+/g, ' '));
	} catch {
		return url;
	}
}

export interface PhasesSheetHandlers {
	onChange(phases: Phase[]): void;
	onClear(): void;
	/** The length a brand-new first phase starts with. */
	currentSeconds(): number;
}

export interface PhasesSheet {
	root: HTMLDialogElement;
	open(phases: readonly Phase[] | null, strings: Strings): void;
	setStrings(strings: Strings): void;
}

export function createPhasesSheet(handlers: PhasesSheetHandlers): PhasesSheet {
	const root = el('dialog', 'sheet');
	let phases: Phase[] = [];
	let strings: Strings | null = null;
	let view: 'edit' | 'share' = 'edit';
	let confirming = false;
	let copiedTimer: number | undefined;

	const commit = (): void => handlers.onChange(phases.map(cleanPhase));

	// Header: Back (share view only), title, Done.
	const header = el('div', 'sheet__header');
	const backBtn = button('sheet__back');
	const backText = el('span', '');
	const title = el('h2', 'sheet__title');
	const doneBtn = button('sheet__done');

	backBtn.append(icon(ICONS.back), backText);
	backBtn.addEventListener('click', () => {
		view = 'edit';
		render();
	});
	doneBtn.addEventListener('click', () => root.close());
	header.append(backBtn, title, doneBtn);

	const body = el('div', 'sheet__body');

	// Edit view.
	const editView = el('div', 'sheet__view');
	const intro = el('p', 'sheet__intro');
	const list = el('ol', 'phase-list');
	const addBtn = button('sheet__add');
	const addText = el('span', '');
	const fullNote = el('p', 'sheet__note');
	const shareBtn = button('timer__primary');
	const clearBtn = button('timer__link');
	const confirmRow = el('div', 'sheet__confirm');
	const confirmText = el('p', 'sheet__confirm-text');
	const confirmYes = button('sheet__danger');
	const confirmNo = button('timer__ghost');

	addBtn.append(icon(ICONS.plus), addText);
	confirmRow.append(confirmText, confirmYes, confirmNo);
	editView.append(intro, list, addBtn, fullNote, shareBtn, clearBtn, confirmRow);

	addBtn.addEventListener('click', () => {
		if (phases.length >= MAX_PHASES) return;
		const last = phases[phases.length - 1];

		phases.push({ name: '', seconds: last ? last.seconds : handlers.currentSeconds() });
		commit();
		render();
		list.querySelector<HTMLInputElement>('li:last-child input')?.focus();
	});
	shareBtn.addEventListener('click', () => {
		view = 'share';
		render();
	});
	clearBtn.addEventListener('click', () => {
		confirming = true;
		render();
		confirmNo.focus();
	});
	confirmNo.addEventListener('click', () => {
		confirming = false;
		render();
	});
	confirmYes.addEventListener('click', () => {
		phases = [];
		confirming = false;
		handlers.onClear();
		render();
	});

	// Share view.
	const shareView = el('div', 'sheet__view');
	const shareIntro = el('p', 'sheet__intro');
	const qrBox = el('div', 'sheet__qr');
	const link = el('p', 'sheet__link');
	const shareActions = el('div', 'timer__actions');
	const copyBtn = button('timer__ghost');
	const sendBtn = button('timer__ghost');
	const copyStatus = el('p', 'sheet__note');

	qrBox.setAttribute('role', 'img');
	link.dir = 'ltr';
	copyStatus.setAttribute('aria-live', 'polite');
	sendBtn.hidden = typeof navigator.share !== 'function';
	shareActions.append(copyBtn, sendBtn);
	shareView.append(shareIntro, qrBox, link, shareActions, copyStatus);

	const currentUrl = (): string => shareUrl(window.location.origin, phases);

	copyBtn.addEventListener('click', () => {
		void navigator.clipboard
			?.writeText(currentUrl())
			.then(() => {
				copyStatus.textContent = strings?.linkCopied ?? '';
				window.clearTimeout(copiedTimer);
				copiedTimer = window.setTimeout(() => {
					copyStatus.textContent = '';
				}, COPIED_MS);
			})
			.catch((error: unknown) => console.info('timer.share: copy refused', error));
	});
	sendBtn.addEventListener('click', () => {
		void navigator
			.share?.({ title: strings?.appName, url: currentUrl() })
			.catch((error: unknown) => console.info('timer.share: share closed', error));
	});

	body.append(editView, shareView);
	root.append(header, body);

	function renderRow(phase: Phase, index: number, s: Strings): HTMLLIElement {
		const row = el('li', 'phase-list__row');
		const name = el('input', 'phase-list__name');
		const less = button('timer__step timer__step--small');
		const clock = el('span', 'phase-list__clock', formatClock(phase.seconds * SECOND_MS));
		const more = button('timer__step timer__step--small');
		const remove = button('phase-list__remove');
		const dial = el('div', 'phase-list__dial');

		name.type = 'text';
		// A Hebrew name in an English UI still reads right-to-left.
		name.dir = 'auto';
		name.value = phase.name;
		name.maxLength = MAX_PHASE_NAME;
		name.placeholder = fill(s.phaseN, { n: index + 1 });
		name.setAttribute('aria-label', `${s.phaseName} ${index + 1}`);
		name.enterKeyHint = 'done';
		name.addEventListener('input', () => {
			phase.name = name.value;
			commit();
			remove.setAttribute('aria-label', fill(s.removePhase, { name: phaseLabel(phase, index, s) }));
		});

		dial.dir = 'ltr';
		clock.setAttribute('aria-live', 'polite');
		less.append(icon(ICONS.minus));
		more.append(icon(ICONS.plus));
		less.setAttribute('aria-label', s.less);
		more.setAttribute('aria-label', s.more);
		const step = (direction: 1 | -1): void => {
			phase.seconds = stepTurnLength(phase.seconds, direction);
			clock.textContent = formatClock(phase.seconds * SECOND_MS);
			commit();
		};

		less.addEventListener('click', () => step(-1));
		more.addEventListener('click', () => step(1));
		dial.append(less, clock, more);

		remove.append(icon(ICONS.close));
		remove.setAttribute('aria-label', fill(s.removePhase, { name: phaseLabel(phase, index, s) }));
		remove.addEventListener('click', () => {
			phases.splice(index, 1);
			commit();
			render();
		});

		row.append(name, dial, remove);

		return row;
	}

	function renderQr(s: Strings): void {
		const url = currentUrl();

		link.textContent = readableUrl(url);
		qrBox.setAttribute('aria-label', s.qrAlt);
		// The SVG comes from our own URL through the qrcode library, never from user HTML.
		void QRCode.toString(url, { type: 'svg', margin: QR_MARGIN_MODULES, errorCorrectionLevel: 'M' })
			.then((svg) => {
				qrBox.innerHTML = svg;
			})
			.catch((error: unknown) => console.info('timer.share: QR failed', error));
	}

	function render(): void {
		const s = strings;

		if (!s) return;
		const isShare = view === 'share' && phases.length > 0;

		title.textContent = isShare ? s.share : s.phases;
		backBtn.hidden = !isShare;
		backText.textContent = s.back;
		doneBtn.textContent = s.done;
		editView.hidden = isShare;
		shareView.hidden = !isShare;

		if (isShare) {
			shareIntro.textContent = s.shareIntro;
			copyBtn.textContent = s.copyLink;
			sendBtn.textContent = s.sendLink;
			renderQr(s);

			return;
		}

		intro.textContent = s.phasesIntro;
		list.replaceChildren(...phases.map((phase, index) => renderRow(phase, index, s)));
		addText.textContent = s.addPhase;
		addBtn.hidden = phases.length >= MAX_PHASES;
		fullNote.textContent = fill(s.phasesFull, { max: MAX_PHASES });
		fullNote.hidden = phases.length < MAX_PHASES;
		shareBtn.textContent = s.share;
		shareBtn.hidden = phases.length === 0;
		clearBtn.textContent = s.clearPhases;
		clearBtn.hidden = phases.length === 0 || confirming;
		confirmRow.hidden = !confirming;
		confirmText.textContent = s.clearPhasesConfirm;
		confirmYes.textContent = s.clearPhases;
		confirmNo.textContent = s.cancel;
	}

	return {
		root,
		open(current, s) {
			phases = (current ?? []).map((phase) => ({ ...phase }));
			strings = s;
			view = 'edit';
			confirming = false;
			render();
			root.showModal();
		},
		setStrings(s) {
			strings = s;
			if (root.open) render();
		},
	};
}
