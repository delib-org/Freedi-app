import m from 'mithril';
import { DEFAULT_GOAL_SCORE, GROUPS_BY } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { rulesShown } from '../planNeedsSettings';
import { languageField } from '../PlanPartLook';
import { lookControl } from '../planLook';
import { penTimeLabel, renderRulesFields } from './rulesFields';

/**
 * The game's rules at the end of the last step: four facts that can be left as they are, and
 * "שינוי" for who wants others. The language and the look of the students' screens wait there too.
 */

const PERCENT = 100;
const PANEL_ID = 'needs-rules-panel';

let open = false;

export function resetRulesLine(): void {
	open = false;
}

function facts(): string[] {
	const { tableSize, proposalMaxWords, penSeconds, goalScore, groupsBy } = rulesShown();
	const divides = groupsBy === GROUPS_BY.students ? GROUPS_BY.students : GROUPS_BY.computer;

	return [
		t('needsEditor.rules.group', { n: tableSize }),
		t(`plan.rules.groups_by_${divides}`),
		t('needsEditor.rules.words', { n: proposalMaxWords ?? 0 }),
		t('needsEditor.rules.pen', { time: penTimeLabel(penSeconds ?? 0) }),
		// A game that rates: the goal is an agreement score, shown from -100 to 100.
		t('needsEditor.rules.goal_agree', {
			n: Math.round((goalScore ?? DEFAULT_GOAL_SCORE) * PERCENT),
		}),
	];
}

export function renderRulesLine(): m.Vnode {
	return m('section.needs-rules', { 'aria-labelledby': 'needs-rules-title' }, [
		m('.needs-rules__line', [
			m('h3.needs-rules__title', { id: 'needs-rules-title' }, t('needsEditor.rules.title')),
			m(
				'ul.chips',
				facts().map((fact) => m('li.chip', fact)),
			),
			m(
				'button.btn.btn--tertiary',
				{
					type: 'button',
					'data-action': 'change-rules',
					'aria-expanded': open ? 'true' : 'false',
					'aria-controls': PANEL_ID,
					onclick: () => {
						open = !open;
					},
				},
				t(open ? 'needsEditor.rules.close' : 'needsEditor.rules.change'),
			),
		]),
		m('.needs-rules__panel', { id: PANEL_ID, hidden: !open }, [
			renderRulesFields(),
			languageField(),
			lookControl(),
		]),
	]);
}
