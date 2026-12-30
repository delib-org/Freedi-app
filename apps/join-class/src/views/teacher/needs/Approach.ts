import m from 'mithril';
import { usesRating } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import '@/styles/needs/check.scss';
import { everyChange } from '@/components/needs/tick';
import { classState } from '@/lib/classroom/classState';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { approachRows } from '@/lib/needs/approach';
import type { ApproachReason, ApproachRow } from '@/lib/needs/approach';
import { awayMarks, watchAwayMarks } from '@/lib/needs/awayMarks';
import { needsStore } from '@/lib/needs/gameListeners';
import { rawNeeds } from '@/lib/needs/rawNeeds';
import { stageCounts } from '@/lib/needs/stageCounts';

/** "Worth going over to", on the private page only: names, and why. No count anywhere else. */

const REASON: Record<ApproachReason, { sign: string; labelKey: string }> = {
	away: { sign: '⏸', labelKey: 'needs.mark.away' },
	idle: { sign: '○', labelKey: 'needs.mark.idle' },
};

function rowsNow(game: ClassNeedsGame | null): ApproachRow[] {
	if (!game || game.status !== 'live' || !classState.rosterLoaded) return [];

	return approachRows({
		game,
		now: serverNow(),
		students: rosterStudents(classState.roster),
		marks: awayMarks.all ?? [],
		wroteUids: rawNeeds.all?.map(({ need }) => need.uid) ?? null,
		pickingUids: stageCounts.pickingUids,
		rating: usesRating(game.plan) ? stageCounts.rating : null,
		tables: classState.tables,
	});
}

interface ApproachState {
	stopMarks: () => void;
	stopTicking: () => void;
}

export const Approach: m.Component<{ game: ClassNeedsGame }, ApproachState> = {
	oninit({ attrs: { game }, state }) {
		state.stopMarks = watchAwayMarks(game.mainId);
	},
	oncreate({ state }) {
		// Twenty seconds away, and half of the part, come with time alone.
		state.stopTicking = everyChange(
			() =>
				rowsNow(needsStore.game)
					.map(({ uid, reason }) => `${uid}${reason}`)
					.join(),
			m.redraw,
		);
	},
	onremove({ state }) {
		state.stopMarks();
		state.stopTicking();
	},
	view({ attrs: { game } }) {
		const rows = rowsNow(game);

		return rows.length === 0
			? null
			: m('section.needs-texts__need.needs-approach', { 'data-testid': 'approach' }, [
					m('h2.needs-texts__heading', t('needs.private.approach')),
					m(
						'ul.needs-approach__rows',
						rows.map(({ uid, name, reason }) =>
							m('li.needs-approach__row', { key: uid, 'data-reason': reason }, [
								m('strong', m('bdi', name)),
								m('span', [
									m('span.needs-check-list__sign', { 'aria-hidden': 'true' }, REASON[reason].sign),
									t(REASON[reason].labelKey),
								]),
							]),
						),
					),
				]);
	},
};
