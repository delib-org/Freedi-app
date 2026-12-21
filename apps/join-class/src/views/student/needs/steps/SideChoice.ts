import m from 'mithril';
import { SIDE_MAX, SIDE_MIN } from '@freedi/shared-types';
import '@/styles/student-c2.scss';
import '@/styles/night/c2.scss';
import { SideSlider } from '@/components/SideSlider';
import { classState } from '@/lib/classroom/classState';
import { sideClaimsOf, sideNamesOf, sideQuestionOf } from '@/lib/classroom/classSettings';
import { setMySide } from '@/lib/classroom/studentWrites';
import { t } from '@/lib/i18n';
import { createLatestSaver } from '@/lib/needs/latestSaver';
import type { LatestSaver, SaveStatus } from '@/lib/needs/latestSaver';
import { SIDE_CENTER } from '../../c2/c2Helpers';
import { NeedsFrame } from '../NeedsFrame';
import type { NeedsStepAttrs } from '../stepScreen';

/**
 * Step 3 (S3): one of five stops between the two sides. Every move saves by itself and "OK"
 * saves at once; the middle is an answer too. Nobody but this student ever sees it. A student
 * who already has a group reads their side: it no longer moves anyone.
 */

const STOPS = 5;
const STOP_STEP = (SIDE_MAX - SIDE_MIN) / (STOPS - 1);
const SAVE_PAUSE_MS = 300;

interface SideChoiceState {
	/** What the student chose on this screen; null shows what is saved. */
	picked: number | null;
	status: SaveStatus;
	saver: LatestSaver<number>;
}

const nearestStop = (side: number): number => Math.round(side / STOP_STEP) * STOP_STEP;

function valueOf(state: SideChoiceState): number {
	return state.picked ?? nearestStop(classState.mySide?.side ?? SIDE_CENTER);
}

function doneLine(key: string): m.Vnode {
	return m('p.needs-done', { role: 'status', 'data-testid': 'needs-side-state' }, t(key));
}

function action(state: SideChoiceState, seated: boolean): m.Children {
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
			save: (side) => setMySide(attrs.main.statementId, side),
			pauseMs: SAVE_PAUSE_MS,
			onStatus: (status) => {
				state.status = status;
				m.redraw();
			},
		});
	},
	onremove({ state }) {
		state.saver.close();
	},
	view({ state, attrs }) {
		const names = sideNamesOf(attrs.main);
		const claims = sideClaimsOf(attrs.main);
		const seated = Boolean(classState.mySubscription?.tableId);

		return m(
			NeedsFrame,
			{
				game: attrs.game,
				instruction: sideQuestionOf(attrs.main),
				action: action(state, seated),
			},
			m(SideSlider, {
				step: STOP_STEP,
				plainMarks: true,
				disabled: seated,
				value: valueOf(state),
				nameA: names.a,
				nameB: names.b,
				claimA: claims.a,
				claimB: claims.b,
				onInput: (value) => {
					state.picked = value;
					state.saver.change(value);
				},
			}),
		);
	},
};
