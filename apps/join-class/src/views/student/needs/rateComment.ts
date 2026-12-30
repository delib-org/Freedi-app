import m from 'mithril';
import { RATING_COMMENT_MAX_CHARS, flattenWhitespace } from '@freedi/shared-types';
import '@/styles/needs/comment.scss';
import { t } from '@/lib/i18n';
import type { CommentDraft } from '@/lib/needs/commentSaver';
import { refusedText } from './refusedText';

/** "What would make it better?" under a proposal that has a face: one sentence to its group. */

export interface CommentAttrs {
	/** What was sent before, from the student's own doc. */
	saved: string | undefined;
	draft: CommentDraft | undefined;
	onType: (text: string) => void;
	onSend: () => void;
}

const PROBLEMS: Partial<Record<CommentDraft['status'], string>> = {
	failed: 'needs.comment.failed',
	late: 'needs.clock.over',
};

export function commentPart({ saved, draft, onType, onSend }: CommentAttrs, key: string): m.Vnode {
	const id = `needs-comment-${key}`;
	const text = draft?.text ?? saved ?? '';
	const sent = draft?.sent ?? saved ?? '';
	const isSent = sent !== '' && flattenWhitespace(text) === sent;
	const isSame = flattenWhitespace(text) === sent;
	const sending = draft?.status === 'sending';
	const problem = draft && PROBLEMS[draft.status];

	return m('.needs-comment', [
		m('label.needs-comment__label', { for: id }, t('needs.comment.ask')),
		m('textarea.needs-comment__area', {
			id,
			dir: 'auto',
			rows: 2,
			maxlength: RATING_COMMENT_MAX_CHARS,
			placeholder: t('needs.comment.hint'),
			value: text,
			'data-testid': 'comment-text',
			oninput: (event: Event) => onType((event.target as HTMLTextAreaElement).value),
		}),
		draft?.status === 'refused' && draft.refusal ? refusedText(text, draft.refusal) : null,
		problem ? m('p.needs-comment__line', { role: 'alert' }, t(problem)) : null,
		isSent
			? m('p.needs-comment__line', { role: 'status', 'data-testid': 'comment-sent' }, [
					m('span', { 'aria-hidden': 'true' }, '✓ '),
					t('needs.comment.sent'),
				])
			: isSame
				? null
				: m(
						'button.btn.btn--secondary',
						{
							type: 'button',
							disabled: sending,
							'data-testid': 'comment-send',
							onclick: onSend,
						},
						t(sending ? 'needs.write.sending' : 'needs.comment.send'),
					),
	]);
}
