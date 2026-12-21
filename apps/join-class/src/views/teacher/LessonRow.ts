import m from 'mithril';
import { CLASS_GAME_KIND } from '@freedi/shared-types';
import { t, getLang } from '@/lib/i18n';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { statusChipOf } from './homeHelpers';
import { lessonRemovable, type RemovalTarget } from '@/lib/removalTargets';
import { lessonExtraOf, lessonWhatOf, whenOf } from '@/lib/teacherHomeLists';
import { renderArchive, wasArchivedHere } from './ArchiveControl';
import { icon } from './ConsoleIcon';
import { renderLessonActionFailure, renderLessonActions } from './LessonActions';

/**
 * One lesson (a game played with one class) as a row (docs/ia/join-class-teacher-home.md 5, 9, 12):
 * the class first, then what was played, when and its status. A lesson with no class leads with
 * what was played; "בלי כיתה" follows as plain text. A current lesson (the home's "ממשיכים
 * מכאן") is the same row drawn large, with a solid "המשך לשיעור". The whole row opens the lesson's
 * console, whatever its status. Beside it sit the actions its state allows (pause or resume,
 * start again, archive: IA 14), above the row's link. The class and the date carry an icon.
 * Used on the home, the class screen and on the plan screen.
 */

const SENTINEL = '\u0001';

/** The main button's words: "המשך למשחק" for a current game, "לתוצאות" for a finished needs game, else "למשחק". */
export function goKeyOf(
	entry: Pick<ClassLessonEntry, 'status' | 'gameKind'>,
	current: boolean,
): string {
	if (current) return 'teacher.row.continue';

	return entry.status === 'ended' && entry.gameKind === CLASS_GAME_KIND.needs
		? 'teacher.row.results'
		: 'teacher.row.open';
}

/** Day and month in the teacher's language ("28.10", "10/28"). */
export function shortDate(ms: number): string {
	return new Date(ms).toLocaleDateString(getLang(), { day: 'numeric', month: 'numeric' });
}

/** "היום", "אתמול", or the date. */
export function whenText(ms: number, now: number = Date.now()): string {
	const when = whenOf(ms, now);
	if (when.kind === 'today') return t('teacher.when.today');
	if (when.kind === 'yesterday') return t('teacher.when.yesterday');

	return shortDate(when.ms);
}

/** "ט׳2", or "בלי כיתה" for a lesson held with no class (and for old lessons). */
export function classLabelOf(entry: ClassLessonEntry): string {
	return entry.link.className.trim() || t('teacher.lesson.class_none');
}

/** The name the teacher gave the lesson, or '' for an old lesson. */
export function givenNameOf(entry: ClassLessonEntry): string {
	return entry.link.lessonName;
}

/** The row's spoken name: the lesson's name, else "<class> · <game>". */
export function rowAriaName(entry: ClassLessonEntry): string {
	return givenNameOf(entry) || `${classLabelOf(entry)} · ${entry.title}`;
}

/**
 * "{{name}} · {{date}}" with the name isolated, so an English name keeps its place in RTL.
 * The name is the one the teacher gave the lesson, else the class. Used in the archive.
 */
export function renderLessonName(entry: ClassLessonEntry): m.Children {
	const [before, after = ''] = t('teacher.lesson.row', {
		class: SENTINEL,
		date: shortDate(entry.createdAt),
	}).split(SENTINEL);

	return [before, m('bdi', { dir: 'auto' }, givenNameOf(entry) || classLabelOf(entry)), after];
}

export function renderChip(entry: ClassLessonEntry): m.Vnode {
	const chip = statusChipOf(entry.status, entry.stepIndex);

	return m('span.status-chip', { class: `status-chip--${chip.mark}` }, [
		m('span.status-mark', { class: `status-mark--${chip.mark}`, 'aria-hidden': 'true' }),
		m('span', t(chip.key, { n: entry.stepIndex + 1, total: entry.stepCount })),
	]);
}

export interface LessonRowOptions {
	/** A line under the name, e.g. "From: <plan> · <game>" on the class screen. */
	context?: string;
	/** Leave the plan and the game out (the plan screen names them): only the extra title stays. */
	withoutWhat?: boolean;
	/** Leave the class out (on the class's own screen). */
	withoutClass?: boolean;
	/** A current lesson on the home: drawn large, "המשך לשיעור" in place of "לשיעור". */
	current?: boolean;
	/** The row's DOM marker, kept for the e2e scripts (`data-open-now`, `data-lesson`). */
	marker?: string;
}

/** The done line of a lesson archived on this screen (with "החזרה"). */
export function renderLessonArchive(entry: ClassLessonEntry): m.Children {
	return renderArchive({ kind: 'lesson', mainId: entry.id }, rowAriaName(entry), {
		allowed: lessonRemovable(entry),
	});
}

function rowClassOf(options: LessonRowOptions): string | undefined {
	return options.current ? 'lesson-row--current' : undefined;
}

export function renderLessonRow(entry: ClassLessonEntry, options: LessonRowOptions = {}): m.Vnode {
	const target: RemovalTarget = { kind: 'lesson', mainId: entry.id };
	const attrs = { key: entry.id, [`data-${options.marker ?? 'lesson'}`]: entry.id };
	if (wasArchivedHere(target)) {
		return m('li.teacher-home__row.lesson-row.lesson-row--done', attrs, renderLessonArchive(entry));
	}
	const what = options.withoutWhat ? lessonExtraOf(entry) : lessonWhatOf(entry);
	const showWhat = what !== '';
	const name = rowAriaName(entry);
	const hasClass = entry.link.className.trim() !== '';
	// With no class the lesson's own name leads; "בלי כיתה" moves down beside the date.
	const whatLeads = !hasClass && showWhat && !options.withoutClass;
	const goKey = goKeyOf(entry, options.current === true);

	return m('li.teacher-home__row.lesson-row', { ...attrs, class: rowClassOf(options) }, [
		m('.lesson-row__main', [
			m('h3.teacher-home__row-title.lesson-row__title', [
				m(
					m.route.Link,
					{
						class: 'lesson-row__link',
						href: `/t/${entry.id}`,
						'data-action': 'open',
						'aria-label': t('teacher.row.for', {
							action: t(goKey),
							name,
						}),
					},
					whatLeads
						? m('bdi.lesson-row__class', { dir: 'auto' }, what)
						: [
								options.withoutClass
									? null
									: m('span.lesson-row__class', [
											hasClass ? icon('users') : null,
											m('bdi', { dir: 'auto' }, classLabelOf(entry)),
										]),
								showWhat ? m('bdi.lesson-row__what', { dir: 'auto' }, what) : null,
							],
				),
			]),
			m('p.lesson-row__meta', [
				renderChip(entry),
				m('span.lesson-row__when', [icon('calendar'), m('span', whenText(entry.createdAt))]),
				whatLeads ? m('span.lesson-row__when', t('teacher.lesson.class_none')) : null,
			]),
			options.context ? m('p.lesson-row__context', { dir: 'auto' }, options.context) : null,
		]),
		m('.lesson-row__tools', [
			// A second, real link to the same place: a press on the pill must open the lesson by
			// itself. Hidden from the keyboard and screen readers, which use the row's named link.
			m(
				m.route.Link,
				{
					class: 'lesson-row__go',
					href: `/t/${entry.id}`,
					'data-action': 'go',
					'aria-hidden': 'true',
					tabindex: -1,
				},
				options.current ? [icon('play'), m('span', t(goKey))] : t(goKey),
			),
			renderLessonActions(entry, name),
			renderLessonActionFailure(entry, name),
		]),
	]);
}
