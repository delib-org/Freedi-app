import m from 'mithril';
import { SEAM_MIX_KEY } from '@freedi/shared-types';
import type { ClassNeedChoice, ClassNeedsGame } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { sideQuestionOf } from '@/lib/classroom/classSettings';
import { t } from '@/lib/i18n';
import { classNeedsStudent } from '@/lib/needs/api';
import { picksOf } from '@/lib/needs/choiceStore';
import { myPicks, watchMyChoice } from '@/lib/needs/myDocs';
import type { Mine } from '@/lib/needs/myDocs';
import { captureException } from '@/lib/sentry';
import { SIDE_CENTER } from '../../c2/c2Helpers';
import { watchTableRoster } from '../../c2/rosterWatch';
import type { TableRosterWatch } from '../../c2/rosterWatch';
import { NeedsFrame } from '../NeedsFrame';
import { SidePicker } from '../SidePicker';
import { groupCard } from '../groupCard';
import { endLate } from '../lateSeat';
import { PickList, pickHint } from '../pickList';
import type { NeedsStepAttrs } from '../stepScreen';
import { watchReturnRequest } from '@/lib/needs/returnRequest';
import type { ReturnRequest } from '@/lib/needs/returnRequest';
import { choice, returnBlock, returnWait } from '../../returnQuestion';

/**
 * A student who comes after the class was divided (S11): their side, if the groups are
 * mixed by it, and the needs that matter most to them, if the class has picked already. Then the
 * server seats them, and the card says where.
 */

const RETRY_MS = 3_000;

interface LateState {
	mainId: string;
	side: number;
	/** The side was answered on this screen: the needs are next. */
	sideGiven: boolean;
	ranked: string[];
	choice: Mine<ClassNeedChoice>;
	/** The student answered, or had nothing to answer: the phone asks for a seat until it has one. */
	asking: boolean;
	refused: boolean;
	timer?: ReturnType<typeof setTimeout>;
	closed: boolean;
	roster: TableRosterWatch;
	back: ReturnRequest;
	/** "No, I just came in": only then may this phone ask for a seat of its own. */
	isNew: boolean;
	/** The server refused the request: they choose, the phone does not choose for them. */
	notConfirmed: boolean;
}

/** The steps the class comes to with its picks made. At the pick itself everyone picks together. */
const AFTER_THE_PICK: readonly string[] = ['groupProposal', 'compare'];

function hasPicked({ plan, stepIndex }: ClassNeedsGame): boolean {
	const type = plan.steps[stepIndex]?.type ?? '';
	// The teacher decides where the questions come: before the needs, or after the pick.
	if (type === 'guiding') {
		return plan.steps.slice(0, stepIndex).some((step) => step.type === 'needsPick');
	}

	return AFTER_THE_PICK.includes(type);
}

function owesPicks(game: ClassNeedsGame, { choice }: LateState): boolean {
	return game.needs.length > 0 && hasPicked(game) && myPicks(choice.value, game).length === 0;
}

function owesSide({ plan }: ClassNeedsGame): boolean {
	const chose =
		classState.mySide?.side !== undefined || classState.mySubscription?.sidePickedAt !== undefined;

	return plan.seams.mixKey === SEAM_MIX_KEY.side && !chose;
}

const isSeated = (): boolean => Boolean(classState.mySubscription?.tableId);

/** Asks until this student has a seat. A lost answer is harmless: the server seats a student once. */
async function askForSeat(state: LateState): Promise<void> {
	if (state.closed || isSeated()) return;
	state.asking = true;
	try {
		const answer = await classNeedsStudent({
			action: 'lateJoin',
			mainId: state.mainId,
			...(state.sideGiven ? { side: state.side } : {}),
			...(state.ranked.length > 0 ? { ranked: state.ranked } : {}),
		});
		state.refused = !answer.ok;
	} catch (error) {
		// The first failure is reported; the tries after it say nothing new.
		if (!state.refused) captureException(error, { operation: 'needs.lateJoin' });
		state.refused = true;
	}
	if (state.closed) return;
	m.redraw();
	state.timer = setTimeout(() => void askForSeat(state), RETRY_MS);
}

/** Nothing is left to answer: on to a seat. */
function askWhenAnswered(game: ClassNeedsGame, state: LateState): void {
	const owes = (owesSide(game) && !state.sideGiven) || owesPicks(game, state);
	const back = state.back.state();
	// Approved and still without a group: on to a seat like any latecomer.
	if (back === 'approved') state.isNew = true;
	else if (back !== 'none') return;
	if (!state.isNew) return;
	if (owes || state.asking || state.closed || isSeated()) return;
	void askForSeat(state);
	m.redraw();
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
						state.sideGiven = true;
						askWhenAnswered(game, state);
					},
				},
				t('side.confirm'),
			),
		},
		[
			m('p.needs-lead', [
				m('strong', t('needs.late.title')),
				' ',
				t(owesPicks(game, state) ? 'needs.late.lead_two' : 'needs.late.lead'),
			]),
			m(SidePicker, { main, value: state.side, onInput: (value) => (state.side = value) }),
		],
	);
}

function picksQuestion({ game }: NeedsStepAttrs, state: LateState): m.Children {
	const max = picksOf(game);

	return m(
		NeedsFrame,
		{
			game,
			action: m(
				'button.btn.btn--primary',
				{
					type: 'button',
					'data-testid': 'late-picks',
					disabled: state.ranked.length < max,
					onclick: () => void askForSeat(state),
				},
				t('side.confirm'),
			),
		},
		[
			m('p.needs-lead', t('needs.late.pick', { n: max })),
			m(PickList, {
				needs: game.needs,
				ranked: state.ranked,
				max,
				onChange: (ranked) => (state.ranked = ranked),
			}),
			m(
				'p.needs-pick__hint',
				{ role: 'status' },
				pickHint(state.ranked.length, max, game.needs.length),
			),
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

function joinAsNew(game: ClassNeedsGame, state: LateState): void {
	state.back.drop();
	state.notConfirmed = false;
	state.isNew = true;
	askWhenAnswered(game, state);
}

async function askToReturn(state: LateState): Promise<void> {
	state.notConfirmed = false;
	const name = classState.mySubscription?.user?.displayName?.trim() ?? '';
	const reason = await state.back.ask(name);
	state.notConfirmed = reason !== null && reason !== 'failed';
	m.redraw();
}

/** "Were you already in this game?", then the wait. Null once they are new, or back. */
function returnScreen({ game }: NeedsStepAttrs, state: LateState): m.Children {
	const stage = state.back.state();
	const isRefused = stage === 'denied' || state.notConfirmed;
	if (isRefused || stage === 'waiting') {
		return m(
			NeedsFrame,
			{ game },
			returnWait(
				isRefused,
				() => joinAsNew(game, state),
				() => void askToReturn(state),
			),
		);
	}
	if (state.isNew || stage === 'approved') return null;

	return m(
		NeedsFrame,
		{ game },
		returnBlock(
			t('needs.return.ask'),
			'return-ask',
			[
				choice(
					t('needs.return.yes'),
					'return-yes',
					() => void askToReturn(state),
					'primary',
					state.back.busy(),
				),
				choice(t('needs.return.no'), 'return-no', () => joinAsNew(game, state), 'secondary'),
			],
			state.back.failed(),
		),
	);
}

export const LatePath: m.Component<NeedsStepAttrs, LateState> = {
	oninit({ attrs, state }) {
		Object.assign(state, {
			mainId: attrs.main.statementId,
			side: SIDE_CENTER,
			sideGiven: false,
			ranked: [],
			choice: watchMyChoice(attrs.main.statementId),
			asking: false,
			refused: false,
			closed: false,
			roster: watchTableRoster(attrs.main.statementId),
			back: watchReturnRequest(attrs.main.statementId),
			isNew: false,
			notConfirmed: false,
		});
		askWhenAnswered(attrs.game, state);
	},
	/** What this phone already knew about the student arrives after the screen does. */
	onupdate({ attrs, state }) {
		askWhenAnswered(attrs.game, state);
	},
	onremove({ state }) {
		state.closed = true;
		clearTimeout(state.timer);
		state.roster.stop();
		state.choice.stop();
		state.back.stop();
	},
	view({ attrs, state }) {
		state.roster.sync(classState.mySubscription?.tableId);
		if (isSeated()) return seatedCard(attrs.game, state);
		const returning = returnScreen(attrs, state);
		if (returning) return returning;
		if (!state.asking) {
			const sideFirst = owesSide(attrs.game) && !state.sideGiven;

			return sideFirst ? sideQuestion(attrs, state) : picksQuestion(attrs, state);
		}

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
