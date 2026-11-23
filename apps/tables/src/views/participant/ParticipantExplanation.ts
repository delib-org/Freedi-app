import m from 'mithril';
import { t } from '@/lib/i18n';
import { goTo } from '@/lib/navigate';
import { safeStorage } from '@/lib/safeStorage';
import { canReadExplanation, explanationOf, markExplanationSeen } from '@/logic/explanation';
import { renderMarkdown } from '@/logic/markdown';
import { ParticipantFrame } from '@/components/ParticipantFrame';
import type { ParticipantContext } from '@/components/ParticipantFrame';
import { Redirect } from '@/components/Redirect';
import { participantHomePath } from '@/paths';

/** The page's own screen: what the host wrote, then Continue to whatever the person is up to. */
function explanationScreen(context: ParticipantContext): m.Children {
	const { session } = context;
	const page = explanationOf(session);
	const id = session.tableAssignmentId;

	if (!page || !canReadExplanation(session, context.me !== null)) {
		return m(Redirect, { to: participantHomePath(id) });
	}

	return m('.screen.screen--airy', [
		m('.screen__center', [
			m('span.screen__context', { dir: 'auto' }, session.title),
			page.heroImageUrl
				? m('img.explanation-page__hero', { src: page.heroImageUrl, alt: '', loading: 'lazy' })
				: null,
			m('h1.screen__title.screen__title--hero', { dir: 'auto' }, page.title),
			m(
				'.explanation-page__body.rich-text',
				{ dir: 'auto' },
				m.trust(renderMarkdown(page.content)),
			),
		]),
		m('.screen__foot', [
			m(
				'button.btn.btn--primary.btn--cta',
				{
					type: 'button',
					onclick: () => {
						markExplanationSeen(id, safeStorage);
						goTo(participantHomePath(id));
					},
				},
				t('tableAssignment.continue'),
			),
		]),
	]);
}

/** `/sessions/:id/explanation`: the host's explanation page, first before the name screen and again by link. */
export const ParticipantExplanation: m.Component<{ id: string }> = {
	view({ attrs }) {
		return m(ParticipantFrame, {
			sessionId: attrs.id,
			render: explanationScreen,
		});
	},
};
