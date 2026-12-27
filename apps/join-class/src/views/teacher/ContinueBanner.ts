import m from 'mithril';
import { t } from '@/lib/i18n';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import type { RemovalTarget } from '@/lib/removalTargets';
import { lessonWhatOf } from '@/lib/teacherHomeLists';
import { wasArchivedHere } from './ArchiveControl';
import { renderLessonActionFailure, renderLessonActions } from './LessonActions';
import { classLabelOf, renderLessonArchive, rowAriaName } from './LessonRow';

/**
 * "ממשיכים מכאן" (board 1): the game that is being played, large, on the students' night sky,
 * with a dot for every step and the way back into it.
 */

const WHERE_KEY: Record<ClassLessonEntry['status'], string> = {
	live: 'lesson.step_of',
	paused: 'teacher.home.stopped_at',
	open: 'teacher.row.open_after',
	ended: 'teacher.row.ended',
};

function dotClass(index: number, current: number): string {
	if (index === current) return 'step-dots__dot--now';

	return index < current ? 'step-dots__dot--done' : '';
}

/** One dot per step. The line of words beside it says the same, so it is hidden from a screen reader. */
function renderDots(stepIndex: number, stepCount: number): m.Vnode {
	return m(
		'span.step-dots',
		{ 'aria-hidden': 'true' },
		Array.from({ length: stepCount }, (_, i) =>
			m('span.step-dots__dot', { class: dotClass(i, stepIndex) }),
		),
	);
}

function renderWhere(entry: ClassLessonEntry): m.Vnode {
	const step = t(WHERE_KEY[entry.status], { n: entry.stepIndex + 1, total: entry.stepCount });

	return m('p.continue-banner__where', `${step} · ${t('teacher.home.saved_note')}`);
}

export function renderContinueBanner(entry: ClassLessonEntry): m.Vnode {
	const target: RemovalTarget = { kind: 'lesson', mainId: entry.id };
	if (wasArchivedHere(target)) {
		return m('section.game-card.game-card--done', renderLessonArchive(entry));
	}
	const name = rowAriaName(entry);

	return m(
		'section.continue-banner',
		{ 'aria-labelledby': 'continue-title', 'data-open-now': entry.id },
		[
			m('.continue-banner__words', [
				m('p.continue-banner__lead', t('teacher.home.current')),
				m('h2.continue-banner__title', { id: 'continue-title' }, [
					m('bdi', { dir: 'auto' }, classLabelOf(entry)),
					' · ',
					m('bdi', { dir: 'auto' }, lessonWhatOf(entry)),
				]),
				renderWhere(entry),
			]),
			renderDots(entry.stepIndex, entry.stepCount),
			m('.continue-banner__go', [
				m(
					m.route.Link,
					{
						// gold is for starting a new game, under this banner
						class: 'btn btn--secondary',
						href: `/t/${entry.id}`,
						'data-action': 'open',
						'aria-label': t('teacher.row.for', { action: t('teacher.row.continue'), name }),
					},
					t('teacher.row.continue'),
				),
				m('.folded-actions', renderLessonActions(entry, name)),
			]),
			m('.game-card__failure', renderLessonActionFailure(entry, name)),
		],
	);
}
