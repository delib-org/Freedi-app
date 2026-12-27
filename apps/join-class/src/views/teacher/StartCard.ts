import m from 'mithril';
import type { ClassGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { startPathOf } from '@/lib/lessonLinks';
import type { PlanRow } from '@/lib/planTree';
import { coverOf } from './CoverControl';
import { renderCover } from './gameCover';
import { detailText, editPathOf, renderPlanChips } from './PlanCard';
import { isPlayable, planFactsOf } from './planRowFacts';

/**
 * A game plan on the home, under "מתחילים משחק חדש" (docs/ia/join-class-start-from-plan.md): a ready
 * one has one gold button, "מתחילים משחק"; an unfinished one says what is missing and leads there.
 * Editing, renaming and archiving a plan stay in "תכנון משחק".
 */
export function renderStartCard(
	row: PlanRow,
	games: readonly ClassGame[] | undefined,
	classId?: string,
): m.Vnode {
	const facts = planFactsOf(row.title, games);
	// Until its activities are read a plan counts as ready: the start page reads them again anyway.
	const ready = isPlayable(row.title, games) !== false;
	const href = ready ? startPathOf(row.planId, { classId }) : editPathOf(row, facts);
	const action = t(ready ? 'teacher.lesson.new' : 'classPlan.finish');

	return m('li.plan-row', { key: row.planId, 'data-start-card': row.planId }, [
		renderCover(facts?.kind ?? 'classic', 'medium', coverOf(row.doc)),
		m('.plan-row__body', [
			m(
				'h3.plan-row__title.plan-row__title--alone',
				{ dir: 'auto' },
				m(m.route.Link, { class: 'plan-row__link', href, tabindex: -1 }, row.title),
			),
			renderPlanChips(facts),
			m('p.plan-row__detail', detailText(row, facts, ready)),
			m(
				'.plan-row__actions',
				m(
					m.route.Link,
					{
						class: `btn ${ready ? 'btn--gold' : 'btn--secondary'}`,
						href,
						'data-action': ready ? 'play-plan' : 'finish-plan',
						'aria-label': t('teacher.row.for', { action, name: row.title }),
					},
					action,
				),
			),
		]),
	]);
}
