import m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import '@/styles/student-replies.scss';
import { t } from '@/lib/i18n';

export interface PinnedReplyAttrs {
	reply: Statement;
}

/**
 * The comment the owner is answering, pinned above the edit box (visible while
 * writing), with the one guide line: rewrite it clearer, then save the new version.
 * The words are the classmate's; nothing here writes for the student.
 */
export const PinnedReply: m.Component<PinnedReplyAttrs> = {
	view({ attrs }) {
		return m('.pinned-reply', { 'data-testid': 'pinned-reply', role: 'note' }, [
			m('p.pinned-reply__label', t('reply.pinned_label')),
			m('p.pinned-reply__text', { dir: 'auto' }, attrs.reply.statement),
			m('p.pinned-reply__guide', t('reply.rewrite_guide')),
		]);
	},
};
