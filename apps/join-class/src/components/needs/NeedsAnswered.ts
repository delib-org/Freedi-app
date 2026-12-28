import m from 'mithril';
import type { ClassNeed } from '@freedi/shared-types';
import '@/styles/needs/answered.scss';
import { t } from '@/lib/i18n';

/** Which of the class's needs a proposal answers and which it does not, both as lists. */

export interface NeedsAnsweredAttrs {
	needs: readonly ClassNeed[];
	/** The ids of the needs it answers. */
	answered: readonly string[];
}

function list(titleKey: string, needs: readonly ClassNeed[], testId: string): m.Children {
	if (needs.length === 0) return null;

	return m('.needs-met__part', { 'data-testid': testId }, [
		m('p.needs-met__title', `${t(titleKey)} (${needs.length})`),
		m(
			'ul.needs-met__list',
			needs.map(({ needId, text }) => m('li', { key: needId, dir: 'auto' }, text)),
		),
	]);
}

export const NeedsAnswered: m.Component<NeedsAnsweredAttrs> = {
	view({ attrs: { needs, answered } }) {
		const ids = new Set(answered);

		return m('.needs-met', [
			list(
				'needs.ours.yes',
				needs.filter(({ needId }) => ids.has(needId)),
				'needs-answered',
			),
			list(
				'needs.results.unanswered',
				needs.filter(({ needId }) => !ids.has(needId)),
				'needs-unanswered',
			),
		]);
	},
};
