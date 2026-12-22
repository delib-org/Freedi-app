import m from 'mithril';
import type { ClassPlan } from '@freedi/shared-types';
import { planTitleOf } from '@/lib/allGames';
import { t } from '@/lib/i18n';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { gamePathOf } from '@/lib/lessonLinks';
import { sameName } from './homeHelpers';
import { gamesOfPlan } from './planGamesCache';

/** Marks where the plan's name goes in the translated "From: {{plan}}" line. */
const NAME_SLOT = '\u0001';

/**
 * "מתוך: <plan>" on the row of a game: its name leads into the plan's editor, for the teacher who
 * owns the plan and while the activity it was played from still exists. Otherwise it is only words.
 */
export function renderPlanOf(entry: ClassLessonEntry, plans: readonly ClassPlan[]): m.Children {
	const { planId, gameId } = entry.link;
	const title = planTitleOf(entry, plans);
	const owned = plans.some((plan) => plan.planId === planId);
	const editable = owned && gamesOfPlan(planId)?.some((game) => game.gameId === gameId) === true;
	// a plan of the same name, with no way to it, would only repeat the row's own name
	if (!editable && sameName(title, entry.title)) return null;
	const [before, after = ''] = t('teacher.class.from', { plan: NAME_SLOT }).split(NAME_SLOT);
	const name = m('bdi', { dir: 'auto' }, title);

	return [
		before,
		editable
			? m(
					m.route.Link,
					{
						class: 'lesson-row__plan',
						href: gamePathOf(planId, gameId),
						'data-action': 'plan-of',
						'aria-label': t('teacher.row.for', { action: t('classPlan.edit'), name: title }),
					},
					name,
				)
			: name,
		after,
	];
}
