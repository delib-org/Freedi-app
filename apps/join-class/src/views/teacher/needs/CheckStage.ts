import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import '@/styles/needs/check.scss';
import { everyChange } from '@/components/needs/tick';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { groupProposals } from '@/lib/needs/groupProposals';
import { needsStore } from '@/lib/needs/gameListeners';
import { partAt } from '@/lib/needs/gameState';
import { passedCount, teacherChecks } from '@/lib/needs/teacherCheck';
import { approvePassed, isChangingGroups } from './gameActions';
import { askToShowTexts } from './MoreMenu';

/**
 * The stage while the class waits for the teacher, and the line about new versions while the
 * groups improve. The class may be looking: numbers only, never a text.
 */

/** After this long the bar's button draws her eye, calmly. */
export const ATTENTION_AFTER_MS = 60_000;

const waitsLong = (game: ClassNeedsGame | null): boolean =>
	game !== null && serverNow() - (game.enteredAt ?? serverNow()) >= ATTENTION_AFTER_MS;

const privateLink = (mainId: string): m.Vnode =>
	m(
		'button.needs-button',
		{ type: 'button', 'data-testid': 'stage-private', onclick: () => askToShowTexts(mainId) },
		t('needs.texts.private'),
	);

export const CheckStage: m.Component<{ game: ClassNeedsGame }, { stop: () => void }> = {
	oncreate({ state }) {
		state.stop = everyChange(() => String(waitsLong(needsStore.game)), m.redraw);
	},
	onremove({ state }) {
		state.stop();
	},
	view({ attrs: { game } }) {
		return m(
			'.needs-check-stage',
			{ 'data-attention': String(waitsLong(game)), 'data-testid': 'check-stage' },
			[
				m('p.needs-big', { role: 'status', 'data-testid': 'stage-check' }, t('needs.check.wait')),
				privateLink(game.mainId),
			],
		);
	},
};

export function newVersions(game: ClassNeedsGame): m.Children {
	// The class rates again: its texts are fixed.
	if (partAt(game)?.key === NEEDS_PART.rateAgain) return null;
	const n = teacherChecks(game) ? passedCount(groupProposals.all ?? []) : 0;
	if (n === 0) return null;

	return m('.needs-check-new', { 'data-testid': 'stage-new-versions' }, [
		m(
			'button.needs-button.needs-button--primary',
			{
				type: 'button',
				'data-testid': 'approve-new',
				disabled: isChangingGroups(),
				onclick: () => void approvePassed(game.mainId),
			},
			t('needs.bar.approve_new', { n }),
		),
		privateLink(game.mainId),
	]);
}
