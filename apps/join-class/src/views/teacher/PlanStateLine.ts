import m from 'mithril';
import { t } from '@/lib/i18n';
import { gapHref, type GapLine, type PlanState } from './planReadinessView';

/**
 * "מוכן לשחק" or "נשארו n צעדים", with what is missing by name, each a way to it (planning IA 6,
 * 9), a link into the editor. No warning colour: the words carry it.
 */

export function stateWords(state: PlanState): string {
	if (state.ready) return t('classPlan.ready');

	return state.missing === 1
		? t('classPlan.missing_one')
		: t('classPlan.missing_count', { n: state.missing });
}

export interface StateLineAttrs {
	state: PlanState;
	planId: string;
	gameId: string;
}

function gapItem({ planId, gameId }: StateLineAttrs, line: GapLine): m.Vnode {
	return m(
		'li.plan-state__gap',
		{ key: line.key },
		m(
			m.route.Link,
			{ class: 'plan-state__link', href: gapHref(planId, gameId, line), 'data-gap': line.key },
			t(line.labelKey),
		),
	);
}

export const PlanStateLine: m.Component<StateLineAttrs> = {
	view({ attrs }) {
		const { state } = attrs;
		if (!state.applies) return null;

		return m('.plan-state', { 'data-testid': 'plan-state', 'data-ready': String(state.ready) }, [
			m('p.plan-state__words', [
				m('span.plan-state__mark', { 'aria-hidden': 'true' }, state.ready ? '✓' : '•'),
				m('strong', stateWords(state)),
			]),
			state.ready
				? null
				: m('.plan-state__missing', [
						m('p.plan-state__lead', t('classPlan.missing_lead')),
						m(
							'ul.plan-state__gaps',
							state.lines.map((line) => gapItem(attrs, line)),
						),
					]),
		]);
	},
};
