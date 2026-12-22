import m from 'mithril';
import type { ClassGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { gamePathOf } from '@/lib/lessonLinks';
import { coverUrlOfPlan } from '@/lib/planCovers';
import { removalKey, type RemovalTarget } from '@/lib/removalTargets';
import { archiveNow, isArchiveBusy, renderArchive, renderArchiveFailure } from './ArchiveControl';
import { renderCover } from './gameCover';
import { renderFoldedMenu } from './foldedMenu';
import { playedText, renderPlanChips } from './PlanCard';
import { planFactsOf } from './planRowFacts';

/** One activity of a plan that has several, as a card to open in the editor. It never leads to a game. */
export function renderActivityCard(
	planTitle: string,
	game: ClassGame,
	timesPlayed: number,
): m.Vnode {
	const { planId, gameId, title } = game;
	const facts = planFactsOf(planTitle, [game]);
	const target: RemovalTarget = { kind: 'game', planId, gameId };
	const edit = t('classPlan.edit');

	return m('li.plan-row', { key: gameId, 'data-game': gameId }, [
		renderCover(facts?.kind ?? 'classic', 'medium', { url: coverUrlOfPlan(planId) }),
		m('.plan-row__body', [
			m(
				'h2.plan-row__title',
				{ dir: 'auto' },
				m(
					m.route.Link,
					{ class: 'plan-row__link', href: gamePathOf(planId, gameId), 'data-action': 'plan-open' },
					title,
				),
			),
			renderPlanChips(facts),
			m('p.plan-row__detail', playedText(timesPlayed)),
			renderArchiveFailure(target, title),
			m(
				'.plan-row__actions',
				m(
					m.route.Link,
					{
						class: 'btn btn--primary',
						href: gamePathOf(planId, gameId),
						'data-action': 'edit-plan',
						'aria-label': t('teacher.row.for', { action: edit, name: title }),
					},
					edit,
				),
			),
		]),
		m(
			'.folded-actions',
			renderFoldedMenu(gameId, title, [
				{
					action: 'archive',
					icon: 'archive',
					label: t('teacher.archive.action'),
					name: title,
					disabled: isArchiveBusy(target),
					archiveKey: removalKey(target),
					onpick: () => void archiveNow(target, title),
				},
			]),
		),
	]);
}

/** An activity archived on this screen: its done line stays, with "החזרה", until the teacher leaves. */
export function renderArchivedActivity({ planId, gameId, title }: ClassGame): m.Vnode {
	return m(
		'li.plan-row.plan-row--done',
		{ key: gameId, 'data-game-removed': gameId },
		renderArchive({ kind: 'game', planId, gameId }, title),
	);
}
