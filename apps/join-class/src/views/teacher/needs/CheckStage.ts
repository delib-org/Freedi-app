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
import { CheckList } from './CheckList';

/**
 * The stage while the class waits for the teacher, who reads the proposals here and decides, and
 * the line about new versions while the groups improve. She has one screen, and the class sees it.
 */

/** After this long the bar's button draws her eye, calmly. */
export const ATTENTION_AFTER_MS = 60_000;

const waitsLong = (game: ClassNeedsGame | null): boolean =>
	game !== null && serverNow() - (game.enteredAt ?? serverNow()) >= ATTENTION_AFTER_MS;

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
				m(CheckList, { game, onBoard: true }),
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
		m('details.needs-check-new__read', [
			m('summary', t('needs.check.read')),
			m(CheckList, { game, onBoard: true }),
		]),
	]);
}
