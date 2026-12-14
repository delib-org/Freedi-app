import m from 'mithril';
import '@/styles/teacher-threads.scss';
import { t } from '@/lib/i18n';
import type { WrittenText } from '@/lib/classroom/textsHelpers';
import { HideControl } from './HideControl';
import { TeacherReplies, visibleReplyCount } from './TeacherReplies';
import { estimateNote } from '@/components/EstimateLine';
import type { EstimateView } from '@/lib/classroom/impactEstimate';
import { estimatePath } from '@/lib/classroom/estimateRoutes';
import { restoreTeacherPlace } from '@/lib/classroom/estimateReturn';

/**
 * One proposal in "מה כתבו" (IA 24.1): a block with two levels, never a flat
 * list. The parent is the proposal itself: its eyebrow, the text, who wrote it
 * (real name), how many rated it and how many replied, its state and its hide
 * control. Its replies, children of the block, sit under it (TeacherReplies).
 * A hidden proposal stays greyed, its replies still visible to the teacher.
 * The impact estimate's line (or, for the teacher only, the note that its
 * calculation failed) sits right under the text.
 */

export interface ProposalBlockAttrs {
	text: WrittenText;
	mainId: string;
	/** What the estimate rule decided for this proposal; absent = no line. */
	estimate?: EstimateView;
}

function textId(proposalId: string): string {
	return `proposal-block-text-${proposalId}`;
}

function repliesMeta(n: number): string {
	return n === 1 ? t('console.replies_one') : t('console.replies_n', { n });
}

export const ProposalBlock: m.Component<ProposalBlockAttrs> = {
	view({ attrs }) {
		const { text, mainId } = attrs;
		const estimate = attrs.estimate ?? { kind: 'none' };
		const hasLine = estimate.kind === 'line';

		return m(
			'li.proposal-block',
			{
				key: text.id,
				class: text.hidden ? 'proposal-block--hidden' : '',
				'data-testid': 'proposal-block',
				// Back from this proposal's explanation page: the block is in view again, focus on its link.
				oncreate: (vnode: m.VnodeDOM) => {
					restoreTeacherPlace(text.id, vnode.dom as HTMLElement);
				},
			},
			[
				m('div.proposal-block__parent', [
					m('p.proposal-block__eyebrow', t('console.proposal_label')),
					m(
						'p.proposal-block__text',
						{ dir: 'auto', id: hasLine ? textId(text.id) : undefined },
						text.text,
					),
					estimateNote({
						view: estimate,
						href: estimatePath('t', mainId, text.id),
						proposalId: text.id,
						describedBy: hasLine ? textId(text.id) : undefined,
					}) ?? null,
					m('p.written-card__meta', [
						text.author ? m('span', text.author) : null,
						text.enteredByTeacher
							? m(
									'span.written-card__entered',
									{ 'data-testid': 'entered-by-teacher' },
									t('console.entered_by_teacher'),
								)
							: null,
						m(
							'span',
							text.ratings === 1
								? t('console.ratings_one')
								: t('console.ratings_n', { count: text.ratings }),
						),
						m('span', repliesMeta(visibleReplyCount(text.id))),
						text.hidden ? m('span.written-card__flag.chip-hidden', t('console.hidden_flag')) : null,
					]),
					m(HideControl, { statementId: text.id, hidden: text.hidden, testId: 'proposal-hide' }),
				]),
				m('div.proposal-block__children', m(TeacherReplies, { mainId, proposalId: text.id })),
			],
		);
	},
};
