import m from 'mithril';
import { t } from '@/lib/i18n';
import { planPathOf } from '@/lib/lessonLinks';
import { removedCount, type RemovedItems } from '@/lib/removedItems';
import { filterLessons } from './homeHelpers';
import { PLAN_FILTER_FROM } from './lessonPickerFlow';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { canDeleteForGood, lessonsLeftOf } from '@/lib/permanentDelete';
import { getUserState } from '@/lib/user';
import type { RemovalTarget } from '@/lib/removalTargets';
import { isDeleteBusy, renderDelete, wasDeleted } from './DeleteControl';
import { icon } from './ConsoleIcon';
import { givenNameOf, renderLessonName, rowAriaName } from './LessonRow';
import { renderRestore } from './ArchiveControl';
import { renderArchivedClassRows } from './ClassDesk';

/**
 * "ארכיון (N)": what the teacher archived, each kind on the page of its own (planning IA 8): plans and
 * activities on "תכנון משחק", games and classes on "משחקים". The rules are in
 * join-class-remove-lessons.md. A collapsed disclosure at the bottom of the page,
 * shown only when something is archived. Fixed groups, most
 * recently archived first (classes by name; a class has "החזרה" only). Each row has "החזרה" beside its name and, set apart at the row's end,
 * "מחיקה לצמיתות" (the one delete that cannot be undone, and it asks first).
 */

let filterText = '';

/** Forget the filter when the home opens again. */
export function resetArchiveSection(): void {
	filterText = '';
}

function renderFilter(): m.Children {
	return m('input.teacher-home__filter', {
		type: 'search',
		value: filterText,
		placeholder: t('teacher.home.filter'),
		'aria-label': t('teacher.home.filter'),
		oninput: (e: Event) => {
			filterText = (e.target as HTMLInputElement).value;
		},
	});
}

function renderGroup(titleKey: string, rows: m.Vnode[]): m.Children {
	if (rows.length === 0) return null;

	return m('section', { 'aria-label': t(titleKey) }, [
		m('h3.teacher-home__archive-group-title', t(titleKey)),
		m('ul.teacher-home__list', rows),
	]);
}

/** "החזרה" and "מחיקה לצמיתות" of one row. */
function renderRowActions(
	target: RemovalTarget,
	restoreName: string,
	deleteName: string,
	entries: readonly ClassLessonEntry[],
	unfinished: boolean,
): m.Children {
	// Only who may delete it sees the button: a co-teacher's delete would always fail.
	const mayDelete = canDeleteForGood(target, entries, getUserState().user?.uid);

	// A delete that began and did not finish: Restore would only be refused, so only delete shows.
	return [
		m(
			'.teacher-home__row-actions',
			unfinished
				? isDeleteBusy(target)
					? null
					: m('p.teacher-home__hint', { role: 'status' }, t('teacher.delete.unfinished'))
				: renderRestore(target, restoreName),
		),
		mayDelete
			? m(
					'.archive-control__danger-zone',
					renderDelete(target, deleteName, lessonsLeftOf(target, entries)),
				)
			: null,
	];
}

export interface ArchiveSectionOptions {
	/** Every game the teacher has, to tell a plan or activity that still has games. */
	entries: readonly ClassLessonEntry[];
	/** The archived classes are listed too (on "משחקים"). */
	withClasses?: boolean;
}

export function renderArchiveSection(
	items: RemovedItems,
	{ entries, withClasses = false }: ArchiveSectionOptions,
): m.Children {
	const classRows = withClasses ? renderArchivedClassRows() : [];
	const total = removedCount(items) + classRows.length;
	if (total === 0) return null;
	const filtering = total > PLAN_FILTER_FROM;
	const keep = <T extends { title: string }>(list: readonly T[]): T[] =>
		filtering ? filterLessons(list, filterText) : [...list];

	const plans = keep(items.plans)
		.filter((p) => !wasDeleted({ kind: 'plan', planId: p.planId }))
		.map((p) =>
			m('li.teacher-home__row', { key: p.planId, 'data-archived-plan': p.planId }, [
				m(
					'h4.teacher-home__row-title',
					{ dir: 'auto' },
					m(
						m.route.Link,
						{
							class: 'teacher-home__row-link',
							href: planPathOf(p.planId),
							'data-action': 'plan-open',
						},
						p.title,
					),
				),
				renderRowActions(
					{ kind: 'plan', planId: p.planId },
					p.title,
					p.title,
					entries,
					p.deletingAt !== undefined,
				),
			]),
		);
	const games = keep(items.games)
		.filter((g) => !wasDeleted({ kind: 'game', planId: g.planId, gameId: g.gameId }))
		.map((g) =>
			m('li.teacher-home__row', { key: g.gameId, 'data-archived-game': g.gameId }, [
				m('h4.teacher-home__row-title', { dir: 'auto' }, g.title),
				m('p.teacher-home__archive-context', { dir: 'auto' }, g.planTitle),
				renderRowActions(
					{ kind: 'game', planId: g.planId, gameId: g.gameId },
					g.title,
					g.title,
					entries,
					g.deletingAt !== undefined,
				),
			]),
		);
	const lessons = items.lessons
		.filter((l) => !wasDeleted({ kind: 'lesson', mainId: l.entry.id }))
		.filter((l) => keep([{ title: `${l.planTitle} ${l.gameTitle}` }]).length > 0)
		.map((l) =>
			m('li.teacher-home__row', { key: l.entry.id, 'data-archived-lesson': l.entry.id }, [
				m('h4.teacher-home__row-title', { dir: 'auto' }, renderLessonName(l.entry)),
				m('p.teacher-home__archive-context', { dir: 'auto' }, `${l.planTitle} · ${l.gameTitle}`),
				renderRowActions(
					{ kind: 'lesson', mainId: l.entry.id },
					givenNameOf(l.entry) || l.gameTitle,
					rowAriaName(l.entry),
					entries,
					l.entry.deletingAt !== undefined,
				),
			]),
		);

	return m('details.teacher-home__archive', { 'data-testid': 'archive' }, [
		m('summary.teacher-home__archive-summary', [
			icon('archive'),
			m('span', t('teacher.archive.title', { n: total })),
		]),
		m('p.teacher-home__archive-help', t('teacher.archive.help')),
		filtering ? renderFilter() : null,
		renderGroup('teacher.archive.plans', plans),
		renderGroup('teacher.archive.games', games),
		renderGroup('teacher.archive.lessons', lessons),
		renderGroup('teacher.archive.classes', classRows),
	]);
}
