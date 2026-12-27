import m from 'mithril';
import type { ClassGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { minutesText } from '@/lib/classroom/needsPlanTime';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { gamePathOf, planPathOf, startPathOf } from '@/lib/lessonLinks';
import type { PlanRow } from '@/lib/planTree';
import type { RemovalTarget } from '@/lib/removalTargets';
import { renderArchive, wasArchivedHere } from './ArchiveControl';
import { coverOf } from './CoverControl';
import { renderCover } from './gameCover';
import { gameChipsOf, gamesWorthNaming } from './homeHelpers';
import { stateWords } from './PlanStateLine';
import { gapHref, type PlanState } from './planReadinessView';
import { isPlayable, planFactsOf, type PlanFacts } from './planRowFacts';
import { PLAN_KIND } from './planKinds';
import { renderPlanMenu, renderPlanMenuFailure } from './PlanMenu';
import { isRenaming, renderRenameForm } from './planRename';

/**
 * A planned game, as a card on "תכנון משחק" (board 2; Tal, 2026-12-21: planning is for planning):
 * its cover, its name, its kind and whether it is ready. The card and "עריכה" open the editor, at
 * the first thing that is missing; a ready plan also has "מתחילים משחק" (Trello 40exOw54). How
 * often it was played is a fact, not a way there.
 */

/** A card archived on this screen: its done line (with "החזרה") stays until the teacher leaves. */
function renderArchivedCard(row: PlanRow): m.Vnode | null {
	const target: RemovalTarget = { kind: 'plan', planId: row.planId };
	if (!wasArchivedHere(target)) return null;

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

/** What is missing, or how long it takes and how often it was played. */
export function detailText(row: PlanRow, facts: PlanFacts | null, playable = true): string {
	if (facts?.state && !facts.state.ready && facts.gameCount === 1) return missingText(facts.state);
	if (facts && !facts.state && !playable) {
		return t('classPlan.almost', { list: t('plan.challenge.title') });
	}
	const played = playedText(row.lessons.length);
	if (!facts || facts.totalSeconds === null) return played;

	return `${t('plan.steps.minutes', { n: minutesText(facts.totalSeconds) })} · ${played}`;
}

/** The editor of the plan's one activity; with several, the page that lists them to edit. */
export function editPathOf(row: PlanRow, facts: PlanFacts | null): string {
	if (!facts || facts.gameCount !== 1) return planPathOf(row.planId);
	const gap = facts.state?.lines[0];

	return gap ? gapHref(row.planId, facts.gameId, gap) : gamePathOf(row.planId, facts.gameId);
}

function renderTitle(row: PlanRow, href: string): m.Vnode {
	if (row.doc && isRenaming(row.planId)) return renderRenameForm(row.doc);

	return m(
		'h3.plan-row__title',
		{ dir: 'auto' },
		m(m.route.Link, { class: 'plan-row__link', href, 'data-action': 'plan-open' }, row.title),
	);
}

function renderEdit(row: PlanRow, href: string): m.Children {
	const action = t('classPlan.edit');

	return m(
		m.route.Link,
		{
			class: 'btn btn--primary',
			href,
			'data-action': 'edit-plan',
			'aria-label': t('teacher.row.for', { action, name: row.title }),
		},
		action,
	);
}

/** "מתחילים משחק" on a ready plan: to the start page, as at the editor's end. */
function renderPlay(row: PlanRow, playable: boolean): m.Children {
	if (!playable) return null;
	const action = t('teacher.lesson.new');

	return m(
		m.route.Link,
		{
			class: 'btn btn--gold',
			href: startPathOf(row.planId, { fromPlanning: true }),
			'data-action': 'play-plan',
			'aria-label': t('teacher.row.for', { action, name: row.title }),
		},
		action,
	);
}

export function renderPlanCard(
	row: PlanRow,
	games: readonly ClassGame[] | undefined,
	entries: readonly ClassLessonEntry[],
): m.Vnode {
	const done = renderArchivedCard(row);
	if (done) return done;
	const facts = planFactsOf(row.title, games);
	const href = editPathOf(row, facts);
	const titles = gamesWorthNaming(
		gameChipsOf(games).map((g) => g.title),
		row.title,
	);

	return m('li.plan-row', { key: row.planId, 'data-plan': row.planId }, [
		renderCover(facts?.kind ?? 'classic', 'medium', coverOf(row.doc)),
		m('.plan-row__body', [
			renderTitle(row, href),
			renderPlanChips(facts),
			m('p.plan-row__detail', detailText(row, facts)),
			titles.length > 0
				? m(
						'p.plan-row__detail',
						{ dir: 'auto' },
						t('classPlan.games', { list: titles.join(' · ') }),
					)
				: null,
			row.doc ? renderPlanMenuFailure(row.doc) : null,
			m('.plan-row__actions', [
				renderPlay(row, isPlayable(row.title, games) === true),
				renderEdit(row, href),
			]),
		]),
		row.doc
			? renderPlanMenu(row.doc, {
					addsActivity: facts?.kind !== PLAN_KIND.needs,
					cover: true,
					entries,
				})
			: null,
	]);
}
