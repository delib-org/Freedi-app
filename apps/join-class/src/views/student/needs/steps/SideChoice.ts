import m from 'mithril';
import { classState } from '@/lib/classroom/classState';
import { sideQuestionOf } from '@/lib/classroom/classSettings';
import { setMySide } from '@/lib/classroom/studentWrites';
import { t } from '@/lib/i18n';
import { createLatestSaver } from '@/lib/needs/latestSaver';
import type { LatestSaver, SaveStatus } from '@/lib/needs/latestSaver';
import { createUnsentAnswer } from '@/lib/needs/unsentAnswer';
import { SIDE_CENTER } from '../../c2/c2Helpers';
import { NeedsFrame } from '../NeedsFrame';
import { SidePicker, nearestStop } from '../SidePicker';
import type { NeedsStepAttrs } from '../stepScreen';

/**
 * Step 3 (S3): one of five stops between the two sides. Every move saves by itself and "OK"
 * saves at once; the middle is an answer too. Nobody but this student ever sees it. A student
 * who already has a group reads their side: it no longer moves anyone.
 */

const SAVE_PAUSE_MS = 300;

const unsent = createUnsentAnswer<number>('joinClass.unsentSide');
/** A side is chosen on no list, so it has one version. */
const SIDE_VERSION = 0;

interface SideChoiceState {
	/** What the student chose on this screen; null shows what is saved. */
	picked: number | null;
	status: SaveStatus;
	saver: LatestSaver<number>;
}

function valueOf(state: SideChoiceState): number {
	return state.picked ?? nearestStop(classState.mySide?.side ?? SIDE_CENTER);
}

function doneLine(key: string): m.Vnode {
	return m('p.needs-done', { role: 'status', 'data-testid': 'needs-side-state' }, t(key));
}

function action(state: SideChoiceState, mainId: string, seated: boolean): m.Children {
	if (seated) return doneLine('needs.side.seated');
	if (state.status === 'retrying') return doneLine('needs.side.retrying');
	const saved = state.picked === null && classState.mySide?.side !== undefined;
	if (saved || state.status === 'saved') return doneLine('needs.side.saved');

	return m(
		'button.btn.btn--primary',
		{
			type: 'button',
			'data-testid': 'side-confirm',
			disabled: state.status === 'saving',
			onclick: () => {
				state.picked = valueOf(state);
				unsent.keep(mainId, SIDE_VERSION, state.picked);
				state.saver.change(state.picked);
				state.saver.flush();
			},
		},
		t(state.status === 'saving' ? 'side.saving' : 'side.confirm'),
	);
}

export const SideChoice: m.Component<NeedsStepAttrs, SideChoiceState> = {
	oninit({ state, attrs }) {
		state.picked = null;
		state.status = 'idle';
		state.saver = createLatestSaver<number>({
			save: async (side) => {
				await setMySide(attrs.main.statementId, side);
				unsent.drop(attrs.main.statementId, SIDE_VERSION, side);
			},
			pauseMs: SAVE_PAUSE_MS,
			onStatus: (status) => {
				state.status = status;
				m.redraw();
			},
		});
		const kept = unsent.read(attrs.main.statementId, SIDE_VERSION);
		if (kept !== null) {
			state.picked = kept;
			state.saver.change(kept);
		}
	},
	onremove({ state }) {
		state.saver.close();
	},
	view({ state, attrs }) {
		const seated = Boolean(classState.mySubscription?.tableId);

		return m(
			NeedsFrame,
			{
				game: attrs.game,
				instruction: sideQuestionOf(attrs.main),
				action: action(state, attrs.main.statementId, seated),
			},
			m(SidePicker, {
				main: attrs.main,
				disabled: seated,
				value: valueOf(state),
				onInput: (value) => {
					state.picked = value;
					unsent.keep(attrs.main.statementId, SIDE_VERSION, value);
					state.saver.change(value);
				},
			}),
		);
	},
};
