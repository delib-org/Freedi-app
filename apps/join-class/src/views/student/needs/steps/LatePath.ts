import m from 'mithril';
import { SEAM_MIX_KEY } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { sideQuestionOf } from '@/lib/classroom/classSettings';
import { t } from '@/lib/i18n';
import { classNeedsStudent } from '@/lib/needs/api';
import { captureException } from '@/lib/sentry';
import { SIDE_CENTER } from '../../c2/c2Helpers';
import { watchTableRoster } from '../../c2/rosterWatch';
import type { TableRosterWatch } from '../../c2/rosterWatch';
import { NeedsFrame } from '../NeedsFrame';
import { SidePicker } from '../SidePicker';
import { groupCard } from '../groupCard';
import { endLate } from '../lateSeat';
import type { NeedsStepAttrs } from '../stepScreen';

/**
 * A student who comes after the class was divided (S11): one question, if the groups are mixed
 * by an answer they have not given; then the server seats them, and the card says where.
 */

const RETRY_MS = 3_000;

interface LateState {
	mainId: string;
	side: number;
	/** The student answered, or had nothing to answer: the phone asks for a seat until it has one. */
	asking: boolean;
	refused: boolean;
	timer?: ReturnType<typeof setTimeout>;
	closed: boolean;
	roster: TableRosterWatch;
}

function owesAnswer({ plan }: ClassNeedsGame): boolean {
	const chose =
		classState.mySide?.side !== undefined || classState.mySubscription?.sidePickedAt !== undefined;

	return plan.seams.mixKey === SEAM_MIX_KEY.side && !chose;
}

const isSeated = (): boolean => Boolean(classState.mySubscription?.tableId);

/** Asks until this student has a seat. A lost answer is harmless: the server seats a student once. */
async function askForSeat(state: LateState, side?: number): Promise<void> {
	if (state.closed || isSeated()) return;
	state.asking = true;
	try {
		const answer = await classNeedsStudent({
			action: 'lateJoin',
			mainId: state.mainId,
			...(side === undefined ? {} : { side }),
		});
		state.refused = !answer.ok;
	} catch (error) {
		// The first failure is reported; the tries after it say nothing new.
		if (!state.refused) captureException(error, { operation: 'needs.lateJoin' });
		state.refused = true;
	}
	if (state.closed) return;
	m.redraw();
	state.timer = setTimeout(() => void askForSeat(state, side), RETRY_MS);
}

function sideQuestion({ main, game }: NeedsStepAttrs, state: LateState): m.Children {
	return m(
		NeedsFrame,
		{
			game,
			instruction: sideQuestionOf(main),
			action: m(
				'button.btn.btn--primary',
				{
					type: 'button',
					'data-testid': 'late-join',
					onclick: () => {
						if (!state.asking) void askForSeat(state, state.side);
					},
				},
				t('side.confirm'),
			),
		},
		[
			m('p.needs-lead', [m('strong', t('needs.late.title')), ' ', t('needs.late.lead')]),
			m(SidePicker, { main, value: state.side, onInput: (value) => (state.side = value) }),
		],
	);
}

function seatedCard(game: ClassNeedsGame, state: LateState): m.Children {
	return m(
		NeedsFrame,
		{
			game,
			action: m(
				'button.btn.btn--primary',
				{ type: 'button', 'data-testid': 'late-done', onclick: endLate },
				t('needs.late.go'),
			),
		},
		[groupCard(game, state.roster, 'needs.late.seated'), m('p.needs-panel', t('needs.late.sit'))],
	);
}

export const LatePath: m.Component<NeedsStepAttrs, LateState> = {
	oninit({ attrs, state }) {
		Object.assign(state, {
			mainId: attrs.main.statementId,
			side: SIDE_CENTER,
			asking: false,
			refused: false,
			closed: false,
			roster: watchTableRoster(attrs.main.statementId),
		});
		if (!isSeated() && !owesAnswer(attrs.game)) void askForSeat(state);
	},
	onremove({ state }) {
		state.closed = true;
		clearTimeout(state.timer);
		state.roster.stop();
	},
	view({ attrs, state }) {
		state.roster.sync(classState.mySubscription?.tableId);
		if (isSeated()) return seatedCard(attrs.game, state);
		if (!state.asking) return sideQuestion(attrs, state);

		return m(
			NeedsFrame,
			{ game: attrs.game },
			m(
				'.needs-card',
				{ role: 'status' },
				m('p.needs-card__title', t(state.refused ? 'needs.late.retry' : 'needs.late.joining')),
			),
		);
	},
};
