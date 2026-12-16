import m from 'mithril';
import type { ClassGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { classPathOf, planPathOf } from '@/lib/lessonLinks';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { FILTER_NO_CLASS, type PlanRow } from '@/lib/planTree';
import { classGroups, recentLessons, type ClassGroup } from '@/lib/teacherHomeLists';
import { renderLessonRow, whenText } from './LessonRow';
import { renderPlanArchive } from './planRowArchive';
import { renderArchive, wasArchivedHere } from './ArchiveControl';
import { planTargetOf } from './planRemoval';
import { gameChipsOf } from './homeHelpers';

/**
 * The three lists of the teacher's home (docs/ia/join-class-teacher-home.md 4): recent lessons,
 * the classes, the lesson plans. Each is a section with a real heading; rows and cards are one
 * link each, with the archive button above the link.
 */

function sectionHead(id: string, titleKey: string): m.Vnode {
	return m('.teacher-home__section-head', m('h2.teacher-home__section-title', { id }, t(titleKey)));
}

/** "Lessons: 4 · last: yesterday", or "No lessons yet". */
export function lessonsSummary(count: number, lastAt: number): string {
	if (count === 0) return t('teacher.summary.none');

	return t('teacher.summary.lessons', { n: count, when: whenText(lastAt) });
}

export function renderRecent(listed: readonly ClassLessonEntry[], now: number): m.Vnode {
	const recent = recentLessons(listed, now);

	return m('section.teacher-home__recent', { 'aria-labelledby': 'recent-title' }, [
		sectionHead('recent-title', 'teacher.home.recent'),
		recent.length > 0
			? m(
					'ul.teacher-home__list.lesson-list',
					recent.map((l) => renderLessonRow(l, { marker: 'open-now' })),
				)
			: m('p.teacher-home__empty', t('teacher.home.recent_empty')),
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
				m('bdi.teacher-home__class-name', { dir: 'auto' }, name),
				m('span.teacher-home__class-summary', lessonsSummary(group.count, group.lastAt)),
			],
		),
	]);
}

/** Shown once the lessons were held with at least one class (or with none). */
export function renderClasses(listed: readonly ClassLessonEntry[]): m.Children {
	const groups = classGroups(listed);
	if (groups.length === 0) return null;

	return m('section.teacher-home__classes', { 'aria-labelledby': 'classes-title' }, [
		sectionHead('classes-title', 'teacher.home.classes'),
		m('ul.teacher-home__class-list', groups.map(renderClassCard)),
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

export function renderPlanCard(row: PlanRow, games: readonly ClassGame[] | undefined): m.Vnode {
	const done = renderArchivedPlanCard(row);
	if (done) return done;
	const titles = gameChipsOf(games).map((g) => g.title);
	const lastAt = Math.max(0, ...row.lessons.map((l) => l.createdAt));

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
			renderPlanArchive(row),
		]),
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
