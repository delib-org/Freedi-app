import m from 'mithril';
import type { ClassGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { minutesText } from '@/lib/classroom/needsPlanTime';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { gamePathOf, planPathOf } from '@/lib/lessonLinks';
import type { PlanRow } from '@/lib/planTree';
import { renderArchive, wasArchivedHere } from './ArchiveControl';
import { renderCover } from './gameCover';
import { gameChipsOf, gamesWorthNaming } from './homeHelpers';
import { stateWords } from './PlanStateLine';
import { gapHref, type PlanState } from './planReadinessView';
import { planTargetOf } from './planRemoval';
import { planFactsOf, type PlanFacts } from './planRowFacts';
import { renderPlanArchive } from './planRowArchive';

/**
 * A planned game, as a card on "תכנון משחק" (board 2): its cover, its name, its kind and whether
 * it is ready, then the one thing to do with it now: play it with a class, or go on planning at
 * the first thing that is missing.
 */

/** A card archived on this screen: its done line (with "החזרה") stays until the teacher leaves. */
function renderArchivedCard(row: PlanRow): m.Vnode | null {
	const target = planTargetOf(row.doc, row, row.planId);
	if (!target || !wasArchivedHere(target)) return null;

	return m(
		'li.plan-row.plan-row--done',
		{ key: row.planId, 'data-plan': row.planId },
		renderArchive(target, row.title),
	);
}

/** `time`: the minutes as one more chip, where no line of words beside it says them. */
export function renderPlanChips(facts: PlanFacts | null, time = ''): m.Children {
	if (!facts) return null;

	return m('p.chips', { 'data-testid': 'plan-facts' }, [
		m('span.chip', t(`classPlan.kind.${facts.kind}`)),
		facts.state
			? m(`span.chip.chip--${facts.state.ready ? 'ready' : 'waiting'}`, stateWords(facts.state))
			: null,
		time !== '' ? m('span.chip.chip--quiet', time) : null,
	]);
}

export function playedText(times: number): string {
	if (times === 0) return t('classPlan.played_none');

	return times === 1 ? t('classPlan.played_one') : t('classPlan.played', { n: times });
}

function missingText(state: PlanState): string {
	return t('classPlan.almost', { list: state.lines.map((line) => t(line.labelKey)).join(', ') });
}

function detailText(row: PlanRow, facts: PlanFacts | null): string {
	if (facts?.state && !facts.state.ready) return missingText(facts.state);
	const played = playedText(row.lessons.length);
	if (!facts || facts.totalSeconds === null) return played;

	return `${t('plan.steps.minutes', { n: minutesText(facts.totalSeconds) })} · ${played}`;
}

function linkButton(
	className: string,
	href: string,
	action: string,
	words: string,
	name: string,
): m.Children {
	return m(
		m.route.Link,
		{
			class: `btn ${className}`,
			href,
			'data-action': action,
			'aria-label': t('teacher.row.for', { action: words, name }),
		},
		words,
	);
}

function renderActions(row: PlanRow, facts: PlanFacts | null): m.Children {
	const name = row.title;
	// Several activities, or an old game with none of its own: the plan's page has them one by one.
	if (!facts || facts.gameCount !== 1) {
		return linkButton(
			'btn--secondary',
			planPathOf(row.planId),
			'plan-page',
			t('classPlan.to_plan'),
			name,
		);
	}
	const gap = facts.state?.lines[0];

	return [
		gap
			? linkButton(
					'btn--gold',
					gapHref(row.planId, facts.gameId, gap),
					'continue-plan',
					t('classPlan.continue'),
					name,
				)
			: linkButton(
					'btn--primary',
					`${planPathOf(row.planId)}?start=${facts.gameId}`,
					'play-plan',
					t('teacher.lesson.new'),
					name,
				),
		linkButton(
			'btn--secondary',
			gamePathOf(row.planId, facts.gameId),
			'edit-plan',
			t('classPlan.edit'),
			name,
		),
	];
}

export function renderPlanCard(
	row: PlanRow,
	games: readonly ClassGame[] | undefined,
	entries: readonly ClassLessonEntry[],
): m.Vnode {
	const done = renderArchivedCard(row);
	if (done) return done;
	const facts = planFactsOf(row.title, games);
	const titles = gamesWorthNaming(
		gameChipsOf(games).map((g) => g.title),
		row.title,
	);

	return m('li.plan-row', { key: row.planId, 'data-plan': row.planId }, [
		renderCover(facts?.kind ?? 'classic'),
		m('.plan-row__body', [
			m(
				'h3.plan-row__title',
				{ dir: 'auto' },
				m(
					m.route.Link,
					{
						class: 'plan-row__link',
						href: planPathOf(row.planId),
						'data-action': 'plan-open',
					},
					row.title,
				),
			),
			renderPlanChips(facts),
			m('p.plan-row__detail', detailText(row, facts)),
			titles.length > 0
				? m(
						'p.plan-row__detail',
						{ dir: 'auto' },
						t('classPlan.games', { list: titles.join(' · ') }),
					)
				: null,
			m('.plan-row__actions', renderActions(row, facts)),
		]),
		renderPlanArchive(row, entries),
	]);
}
