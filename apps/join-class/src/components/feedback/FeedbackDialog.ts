import m from 'mithril';
import { APP_FEEDBACK_NAME_MAX } from '@freedi/shared-types';
import { PROBLEM_FIELD } from '@/lib/feedback/feedbackDraft';
import type { FeedbackField } from '@/lib/feedback/feedbackDraft';
import type { FeedbackWords } from '@/lib/feedback/feedbackWords';
import { isGoogleSignedIn } from '@/lib/user';
import {
	closeFeedback,
	editDraft,
	feedback,
	fieldId,
	submitFeedback,
	writeAnother,
} from './feedbackState';

/**
 * "Write to us": the form and its sent state, in a native <dialog> (focus is
 * trapped, Escape and Android's Back close it, focus returns to the tab).
 */

const TITLE_ID = 'feedback-title';
const PHONE_HINT_ID = 'feedback-phone-hint';

interface DialogAttrs {
	words: FeedbackWords;
}

/** Safari before 15.4 has no showModal: the `open` attribute alone still shows the form. */
function sync(dom: HTMLDialogElement): void {
	const isShown = dom.hasAttribute('open');
	if (feedback.isOpen && !isShown) {
		if (typeof dom.showModal === 'function') dom.showModal();
		else dom.setAttribute('open', '');
		document.getElementById(fieldId('message'))?.focus();
	} else if (!feedback.isOpen && isShown) {
		if (typeof dom.close === 'function') dom.close();
		else dom.removeAttribute('open');
	}
}

function errorId(field: FeedbackField): string {
	return `${fieldId(field)}-error`;
}

/** The error line of a field, or nothing. */
function errorAt(field: FeedbackField, words: FeedbackWords): m.Children {
	const { problem } = feedback;
	if (!problem || PROBLEM_FIELD[problem] !== field) return null;

	return m('p.feedback__error', { id: errorId(field), role: 'alert' }, words.problems[problem]);
}

function fieldAttrs(field: FeedbackField, describedBy?: string): m.Attributes {
	const isWrong = feedback.problem !== null && PROBLEM_FIELD[feedback.problem] === field;

	return {
		id: fieldId(field),
		value: feedback.draft[field],
		readonly: feedback.status === 'sending',
		'aria-invalid': isWrong ? 'true' : undefined,
		'aria-describedby':
			[isWrong ? errorId(field) : '', describedBy].filter(Boolean).join(' ') || undefined,
		oninput: (event: InputEvent & { redraw?: boolean }) => {
			const { value } = event.target as HTMLInputElement | HTMLTextAreaElement;
			// Typing changes nothing on screen: spare the whole app a redraw per letter.
			event.redraw = editDraft(field, value);
		},
	};
}

interface ContactField {
	field: 'email' | 'phone' | 'firstName';
	label: string;
	attrs: m.Attributes;
}

function contactField({ field, label, attrs }: ContactField, words: FeedbackWords): m.Children {
	return m('div.feedback__field', [
		m('label.feedback__label', { for: fieldId(field) }, label),
		// Never offered from the device's memory: it may be another student's.
		m('input.feedback__input', { autocomplete: 'off', ...attrs }),
		errorAt(field, words),
	]);
}

function contactGroup(words: FeedbackWords): m.Children {
	return m('fieldset.feedback__contact', [
		m('legend.feedback__legend', words.contactLegend),
		contactField(
			{
				field: 'email',
				label: words.email,
				attrs: { ...fieldAttrs('email'), type: 'email', dir: 'ltr' },
			},
			words,
		),
		m('div.feedback__pair', [
			contactField(
				{
					field: 'phone',
					label: words.phone,
					attrs: { ...fieldAttrs('phone', PHONE_HINT_ID), type: 'tel', dir: 'ltr' },
				},
				words,
			),
			contactField(
				{
					field: 'firstName',
					label: words.firstName,
					attrs: { ...fieldAttrs('firstName'), type: 'text', maxlength: APP_FEEDBACK_NAME_MAX },
				},
				words,
			),
		]),
		m('p.feedback__note', { id: PHONE_HINT_ID }, words.phoneHint),
	]);
}

function form(words: FeedbackWords): m.Children {
	const { problem, status } = feedback;
	const isSending = status === 'sending';

	return m(
		'form.feedback__body',
		{
			novalidate: true,
			onsubmit: (event: Event) => {
				event.preventDefault();
				void submitFeedback();
			},
		},
		[
			m('p.feedback__note', words.to),
			m('div.feedback__field', [
				m('label.feedback__label', { for: fieldId('message') }, words.messageLabel),
				m('textarea.feedback__input.feedback__input--message', {
					...fieldAttrs('message'),
					rows: 4,
					placeholder: words.messagePlaceholder,
				}),
				errorAt('message', words),
			]),
			m('p.feedback__note', isGoogleSignedIn() ? words.attachedTeacher : words.attached),
			contactGroup(words),
			problem && !PROBLEM_FIELD[problem]
				? m('p.feedback__error', { role: 'alert' }, words.problems[problem])
				: null,
			m(
				'button.btn.btn--primary.feedback__send',
				{ type: 'submit', disabled: isSending, 'data-testid': 'feedback-send' },
				isSending ? words.sending : words.send,
			),
		],
	);
}

function sent(words: FeedbackWords): m.Children {
	return m('div.feedback__body', [
		m(
			'p.feedback__thanks',
			{ tabindex: '-1', oncreate: ({ dom }: m.VnodeDOM) => (dom as HTMLElement).focus() },
			words.sentTitle,
		),
		feedback.sentWithContact ? m('p.feedback__note', words.sentContact) : null,
		m('button.btn.btn--primary', { type: 'button', onclick: closeFeedback }, words.close),
		m('button.btn.btn--secondary', { type: 'button', onclick: writeAnother }, words.sentAgain),
	]);
}

/** True while the press that is now a click began on the backdrop, not on text dragged out of the form. */
let pressBeganOutside = false;

export const FeedbackDialog: m.Component<DialogAttrs> = {
	oncreate: ({ dom }) => sync(dom as HTMLDialogElement),
	onupdate: ({ dom }) => sync(dom as HTMLDialogElement),
	view({ attrs: { words } }) {
		return m(
			'dialog.feedback',
			{
				'aria-labelledby': TITLE_ID,
				onclose: closeFeedback,
				onpointerdown: (event: PointerEvent) => {
					pressBeganOutside = event.target === event.currentTarget;
				},
				onclick: (event: MouseEvent) => {
					if (pressBeganOutside && event.target === event.currentTarget) closeFeedback();
				},
			},
			feedback.isOpen
				? m('div.feedback__panel', [
						m('header.feedback__header', [
							m('h2.feedback__title', { id: TITLE_ID }, words.tab),
							m(
								'button.feedback__close',
								{ type: 'button', 'aria-label': words.close, onclick: closeFeedback },
								m('span', { 'aria-hidden': 'true' }, '✕'),
							),
						]),
						feedback.status === 'sent' ? sent(words) : form(words),
					])
				: null,
		);
	},
};
