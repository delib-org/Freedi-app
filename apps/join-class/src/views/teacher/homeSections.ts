import m from 'mithril';
import { icon, type ConsoleIconName } from './ConsoleIcon';
import type { ClassGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { classPathOf, planPathOf } from '@/lib/lessonLinks';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { FILTER_NO_CLASS, type PlanRow } from '@/lib/planTree';
import {
	classGroups,
	currentLessons,
	hasRealClass,
	recentLessons,
	type ClassGroup,
} from '@/lib/teacherHomeLists';
import { renderLessonRow, whenText } from './LessonRow';
import { renderPlanArchive } from './planRowArchive';
import { renderArchive, wasArchivedHere } from './ArchiveControl';
import { planTargetOf } from './planRemoval';
import { gameChipsOf, gamesWorthNaming } from './homeHelpers';
import { canOpenClasses, deskClasses, renderNewClassButton, renderNewClassForm } from './ClassDesk';
import { classCardsOf } from './classDeskLogic';
import { minutesText } from '@/lib/classroom/needsPlanTime';
import { PLAN_KIND } from './planKinds';
import { planFactsOf, type PlanFacts } from './planRowFacts';
import { stateWords } from './PlanStateLine';

/**
 * The lists of the teacher's home (docs/ia/join-class-teacher-home.md 4, 12): the current lessons
 * (large, first), the other recent lessons, the classes, the lesson plans. Each is a section with
 * a real heading, drawn only when it has something to show; rows and cards are one link each,
 * with the archive button above the link.
 */

function sectionHead(id: string, titleKey: string, mark?: ConsoleIconName): m.Vnode {
	return m(
		'.teacher-home__section-head',
		m('h2.teacher-home__section-title', { id }, [mark ? icon(mark) : null, t(titleKey)]),
	);
}

/** "Lessons: 4 · last: yesterday", or "No lessons yet". */
export function lessonsSummary(count: number, lastAt: number): string {
	if (count === 0) return t('teacher.summary.none');

	return t('teacher.summary.lessons', { n: count, when: whenText(lastAt) });
}

/** "ממשיכים מכאן": every lesson that is running, or made lately and not started, one large card each. */
export function renderCurrent(listed: readonly ClassLessonEntry[], now: number): m.Children {
	const current = currentLessons(listed, now);
	if (current.length === 0) return null;

	return m('section.teacher-home__current', { 'aria-labelledby': 'current-title' }, [
		sectionHead('current-title', 'teacher.home.current'),
		m(
			'ul.teacher-home__list.lesson-list',
			current.map((l) => renderLessonRow(l, { marker: 'open-now', current: true })),
		),
	]);
}

/** The other lessons of the last week; nothing is drawn when there are none. */
export function renderRecent(listed: readonly ClassLessonEntry[], now: number): m.Children {
	const recent = recentLessons(listed, now);
	if (recent.length === 0) return null;

	return m('section.teacher-home__recent', { 'aria-labelledby': 'recent-title' }, [
		sectionHead('recent-title', 'teacher.home.recent'),
		m(
			'ul.teacher-home__list.lesson-list',
			recent.map((l) => renderLessonRow(l, { marker: 'recent' })),
		),
	]);
}

function renderClassCard(group: ClassGroup): m.Vnode {
	const name = group.id === FILTER_NO_CLASS ? t('teacher.lesson.class_none') : group.name;

	return m('li.teacher-home__class', { key: group.id, 'data-class-card': group.id }, [
		m(
			m.route.Link,
			{
				class: 'teacher-home__class-link',
				href: classPathOf(group.id),
				'data-action': 'class-open',
			},
			[
				m('span.teacher-home__class-name', [
					group.id === FILTER_NO_CLASS ? null : icon('users'),
					m('bdi', { dir: 'auto' }, name),
				]),
				m('span.teacher-home__class-summary', lessonsSummary(group.count, group.lastAt)),
			],
		),
	]);
}

/**
 * Shown once a game was held with a real class ("no class" alone would repeat the games), or
 * when she may open classes: then every school class has a card, played or not, and the
 * heading carries "כיתה חדשה" (docs/ia/join-class-teacher-home.md 16).
 */
export function renderClasses(listed: readonly ClassLessonEntry[]): m.Children {
	const groups = classCardsOf(classGroups(listed), deskClasses());
	if (!hasRealClass(groups) && !canOpenClasses()) return null;

	return m('section.teacher-home__classes', { 'aria-labelledby': 'classes-title' }, [
		m('.teacher-home__section-head.class-desk__head', [
			m('h2.teacher-home__section-title', { id: 'classes-title' }, [
				icon('users'),
				t('teacher.home.classes'),
			]),
			renderNewClassButton(),
		]),
		renderNewClassForm(),
		hasRealClass(groups) ? m('ul.teacher-home__class-list', groups.map(renderClassCard)) : null,
	]);
}

/** A plan card archived on this screen: its done line (with "החזרה") stays until the teacher leaves. */
function renderArchivedPlanCard(row: PlanRow): m.Vnode | null {
	const target = planTargetOf(row.doc, row, row.planId);
	if (!target || !wasArchivedHere(target)) return null;

	return m(
		'li.teacher-home__row.teacher-home__row--done',
		{ key: row.planId, 'data-plan': row.planId },
		renderArchive(target, row.title),
	);
}

/** Kind in words, then "מוכן לשחק" or "נשארו n צעדים", then the time: one line under the plan's name. */
function renderFactsLine(facts: PlanFacts): m.Vnode {
	const kindKey =
		facts.kind === PLAN_KIND.needs ? 'classPlan.kind.needs' : 'classPlan.kind.classic';

	return m('p.teacher-home__facts', { 'data-testid': 'plan-facts' }, [
		m('span.teacher-home__kind', t(kindKey)),
		facts.state
			? m(
					`span.teacher-home__state.teacher-home__state--${facts.state.ready ? 'ready' : 'missing'}`,
					stateWords(facts.state),
				)
			: null,
		facts.totalSeconds !== null
			? m(
					'span.teacher-home__time',
					t('plan.steps.minutes', { n: minutesText(facts.totalSeconds) }),
				)
			: null,
	]);
}

export function renderPlanCard(
	row: PlanRow,
	games: readonly ClassGame[] | undefined,
	entries: readonly ClassLessonEntry[],
): m.Vnode {
	const done = renderArchivedPlanCard(row);
	if (done) return done;
	const titles = gamesWorthNaming(
		gameChipsOf(games).map((g) => g.title),
		row.title,
	);
	const lastAt = Math.max(0, ...row.lessons.map((l) => l.createdAt));
	const facts = planFactsOf(row.title, games);

	// the archive button sits on the title's row, as on the plan screen's game cards
	return m('li.teacher-home__row', { key: row.planId, 'data-plan': row.planId }, [
		m('.teacher-home__card-head', [
			m(
				'h3.teacher-home__row-title',
				{ dir: 'auto' },
				m(
					m.route.Link,
					{
						class: 'teacher-home__row-link',
						href: planPathOf(row.planId),
						'data-action': 'plan-open',
					},
					row.title,
				),
			),
			renderPlanArchive(row, entries),
		]),
		facts ? renderFactsLine(facts) : null,
		m('p.teacher-home__counts', lessonsSummary(row.lessons.length, lastAt)),
		titles.length > 0
			? m(
					'p.teacher-home__games',
					{ dir: 'auto' },
					t('classPlan.games', { list: titles.join(' · ') }),
				)
			: null,
	]);
}
