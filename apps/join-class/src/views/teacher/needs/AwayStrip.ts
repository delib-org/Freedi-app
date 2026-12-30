import m from 'mithril';
import type { ClassNeedsGame } from '@freedi/shared-types';
import '@/styles/needs/check.scss';
import { everyChange } from '@/components/needs/tick';
import { classState } from '@/lib/classroom/classState';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { awayUids } from '@/lib/needs/approach';
import { awayMarks, watchAwayMarks } from '@/lib/needs/awayMarks';

/**
 * Who is not in the game now, by name, on the class's board (Tal, 2026-12-30: the teacher has
 * one screen, and the students see that leaving is noticed). A name goes as soon as its student
 * is back; nothing is counted or kept.
 */

function namesNow(): string[] {
	if (!classState.rosterLoaded) return [];
	const away = awayUids(awayMarks.all ?? [], serverNow());

	return rosterStudents(classState.roster)
		.filter(({ uid }) => away.has(uid))
		.map(({ name }) => name || t('table.unnamed'));
}

interface AwayState {
	stopMarks: () => void;
	stopTicking: () => void;
}

export const AwayStrip: m.Component<{ game: ClassNeedsGame }, AwayState> = {
	oninit({ attrs: { game }, state }) {
		state.stopMarks = watchAwayMarks(game.mainId);
	},
	oncreate({ state }) {
		// Twenty seconds away come with time alone.
		state.stopTicking = everyChange(() => namesNow().join(), m.redraw);
	},
	onremove({ state }) {
		state.stopMarks();
		state.stopTicking();
	},
	view() {
		const names = namesNow();

		return m(
			'.needs-away',
			{ role: 'status', 'data-testid': 'away-strip', hidden: names.length === 0 },
			names.length === 0
				? null
				: [
						m('strong.needs-away__title', t('needs.away.board')),
						m(
							'ul.needs-away__names',
							names.map((name) => m('li', m('bdi', name))),
						),
					],
		);
	},
};
