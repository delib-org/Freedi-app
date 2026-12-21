import m from 'mithril';
import { t } from '@/lib/i18n';
import { gapHref, type GapLine, type PlanState } from './planReadinessView';
import type { PartId } from './planKinds';

/**
 * "מוכן לשחק" or "נשארו n צעדים", with what is missing by name, each a way to it (planning IA 6,
 * 9). In the editor a gap opens its part; on the plan page it is a link into the editor. No
 * warning colour: the words carry it.
 */

export function stateWords(state: PlanState): string {
	if (state.ready) return t('classPlan.ready');

	return state.missing === 1
		? t('classPlan.missing_one')
		: t('classPlan.missing_count', { n: state.missing });
}

export interface StateLineAttrs {
	state: PlanState;
	/** In the editor: a gap opens its part. */
	onPart?: (part: PartId) => void;
	/** On the plan page: a gap is a link into the editor of this game. */
	planId?: string;
	gameId?: string;
}

function gapItem(attrs: StateLineAttrs, line: GapLine): m.Vnode {
	const label = t(line.labelKey);
	const part = line.part;
	if (attrs.onPart && part) {
		return m(
			'li.plan-state__gap',
			{ key: line.key },
			m(
				'button.plan-state__link',
				{ type: 'button', 'data-gap': line.key, onclick: () => attrs.onPart?.(part) },
				label,
			),
		);
	}
	if (attrs.planId && attrs.gameId) {
		return m(
			'li.plan-state__gap',
			{ key: line.key },
			m(
				m.route.Link,
				{
					class: 'plan-state__link',
					href: gapHref(attrs.planId, attrs.gameId, line),
					'data-gap': line.key,
				},
				label,
			),
		);
	}

	return m('li.plan-state__gap', { key: line.key }, label);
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
