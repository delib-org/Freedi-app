import m from 'mithril';
import { CLASS_GAME_KIND } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { coverUrlOfPlan } from '@/lib/planCovers';
import type { RemovalTarget } from '@/lib/removalTargets';
import { lessonWhatOf } from '@/lib/teacherHomeLists';
import { wasArchivedHere } from './ArchiveControl';
import { renderCover } from './gameCover';
import { renderLessonActionFailure, renderLessonActions } from './LessonActions';
import {
	classLabelOf,
	goKeyOf,
	renderChip,
	renderLessonArchive,
	rowAriaName,
	whenText,
} from './LessonRow';

/**
 * A game played with a class, as a card on the home (board 1): the cover of its kind, the class
 * and the date, what was played, its state, and one button. The button's link covers the card;
 * the other actions (pause, start again, archive, delete) wait behind "more" on the cover.
 */

export interface GameCardOptions {
	/** It is being played, or waits to start: its button is the solid one. */
	current: boolean;
}

function renderButton(entry: ClassLessonEntry, current: boolean): m.Children {
	const action = t(goKeyOf(entry, current));

	return m(
		m.route.Link,
		{
			class: `btn ${current ? 'btn--primary' : 'btn--secondary'} game-card__go`,
			href: `/t/${entry.id}`,
			'data-action': 'open',
			'aria-label': t('teacher.row.for', { action, name: rowAriaName(entry) }),
		},
		action,
	);
}

export function renderGameCard(entry: ClassLessonEntry, { current }: GameCardOptions): m.Vnode {
	const target: RemovalTarget = { kind: 'lesson', mainId: entry.id };
	const attrs = { key: entry.id, [current ? 'data-open-now' : 'data-recent']: entry.id };
	if (wasArchivedHere(target)) {
		return m('li.game-card.game-card--done', attrs, renderLessonArchive(entry));
	}
	const name = rowAriaName(entry);

	return m('li.game-card', attrs, [
		renderCover(entry.gameKind === CLASS_GAME_KIND.needs ? 'needs' : 'classic', 'small', {
			url: coverUrlOfPlan(entry.link.planId),
		}),
		m('.game-card__body', [
			m('.game-card__head', [
				m('h3.game-card__class', m('bdi', { dir: 'auto' }, classLabelOf(entry))),
				m('span.game-card__when', whenText(entry.createdAt)),
			]),
			m('p.game-card__what', { dir: 'auto' }, lessonWhatOf(entry)),
			renderChip(entry),
			renderButton(entry, current),
		]),
		m('.folded-actions', renderLessonActions(entry, name)),
		m('.game-card__failure', renderLessonActionFailure(entry, name)),
	]);
}
