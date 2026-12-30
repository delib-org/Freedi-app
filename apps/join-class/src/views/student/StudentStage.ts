import m from 'mithril';
import type { LessonStepKey, Statement } from '@freedi/shared-types';
import { lessonStepOf, planStepKeys } from '@/lib/lesson';
import { lessonStatusOfMain } from '@/lib/lessonCore';
import { AllProposalsStep } from './steps/AllProposalsStep';
import { setStudentOffStage, setStudentStage } from '@/lib/studentStage';
import { classState, watchClass } from '@/lib/classroom/classState';
import { studentGateOf } from '@/lib/classroom/studentGate';
import { stopClassOptions } from '@/lib/classroom/classOptionsStore';
import { gateMemory } from '@/lib/classroom/arrivalActions';
import { isConnectedLesson } from '@/lib/classroom/registrationLogic';
import { getUserState } from '@/lib/user';
import { rememberGame } from '@/lib/lastGame';
import { NameGate } from './c2/NameGate';
import { RegisteredNameGate } from './c2/RegisteredNameGate';
import { SeatMoved } from './c2/SeatMoved';
import { OpeningStep } from './steps/OpeningStep';
import { ProposalsStep } from './steps/ProposalsStep';
import { SideStep } from './steps/SideStep';
import { SummaryStep } from './steps/SummaryStep';
import { TableTalkStep } from './steps/TableTalkStep';
import { TablesStep } from './steps/TablesStep';
import { VoteStep } from './steps/VoteStep';
import { WaitingStep } from './steps/WaitingStep';
import { prefetchStepChunks } from './prefetchSteps';
import { finishEntry } from '@/lib/entryTrace';
import { isNeedsGame } from '@/lib/needs/kind';
import { SplashLoader } from '@/views/Splash';
import { needsStage, openNeedsStage } from './needsEntry';
import type { StepAttrs } from './steps/stepSlot';
import type { LessonStateAttrs } from './LessonStateScreen';

/**
 * A student's whole screen for a lesson workspace. Renders the step named by
 * `lessonPlan.stepIndex` (the main statement is kept live by MainHub's
 * subscription, so a teacher's step change and a phone refresh both land here)
 * and delegates to ONE slot file per step (views/student/steps/):
 *   C2: Waiting, Opening, Side, Tables
 *   C3: TableTalk, Proposals, All proposals (IA 19), Vote, Summary
 * Also starts the classroom listeners (`watchClass`) for the student role.
 */

const STEP_COMPONENTS: Record<LessonStepKey, m.Component<StepAttrs>> = {
	waiting: WaitingStep,
	opening: OpeningStep,
	side: SideStep,
	tables: TablesStep,
	tableTalk: TableTalkStep,
	proposals: ProposalsStep,
	allProposals: AllProposalsStep,
	vote: VoteStep,
	summary: SummaryStep,
};

/**
 * The paused / ended screen is its own lazy chunk (with its small stylesheet):
 * a student whose lesson never pauses never downloads it.
 */
let stateScreen: m.ComponentTypes<LessonStateAttrs> | null = null;
let stateLoading = false;

function renderState(main: Statement, status: 'paused' | 'ended'): m.Children {
	if (stateScreen) return m(stateScreen, { main, status });
	if (!stateLoading) {
		stateLoading = true;
		import('./LessonStateScreen')
			.then((mod) => {
				stateScreen = mod.LessonStateScreen;
			})
			.catch((err: unknown) => {
				console.error('[StudentStage] loading the lesson-state screen failed:', err);
			})
			.finally(() => {
				stateLoading = false;
				m.redraw();
			});
	}

	return null;
}

interface StageState {
	/** The last view drew something the student can see (a gate, a step, the paused screen). */
	drewScreen?: boolean;
	stop?: () => void;
	stopReplies?: () => void;
	stopNeeds?: () => void;
	removed?: boolean;
}

export interface StudentStageAttrs {
	main: Statement;
}

export const StudentStage: m.Component<StudentStageAttrs> = {
	oninit(vnode) {
		const state = vnode.state as StageState;
		const needs = isNeedsGame(vnode.attrs.main);
		// A student's way back from the front door; a signed-in teacher looking around is not one.
		if (getUserState().user?.isAnonymous) {
			rememberGame(vnode.attrs.main.statementId, vnode.attrs.main.statement);
		}
		// In a connected lesson nobody joins on their own: the name gate calls `classArriveByName`.
		state.stop = watchClass(vnode.attrs.main.statementId, 'student', {
			autoJoin: !isConnectedLesson(vnode.attrs.main),
			sideLock: !needs,
		});
		if (needs) {
			state.stopNeeds = openNeedsStage(vnode.attrs.main.statementId);

			return;
		}
		// The later steps' code downloads now, not when the teacher presses the button.
		prefetchStepChunks();
		// The replies layer (IA 22) is its own chunk: it is not on the first paint.
		const main = vnode.attrs.main;
		import('./replies/replyHost')
			.then((mod) => {
				if (state.removed) return;
				state.stopReplies = mod.startReplyHost(main);
			})
			.catch((err: unknown) => {
				console.error('[StudentStage] loading the replies layer failed:', err);
			});
	},

	// The first time a screen of the game is really on the page, the entry is over (lib/entryTrace.ts).
	oncreate(vnode) {
		if ((vnode.state as StageState).drewScreen) finishEntry();
	},

	onupdate(vnode) {
		if ((vnode.state as StageState).drewScreen) finishEntry();
	},

	onremove(vnode) {
		const state = vnode.state as StageState;
		state.removed = true;
		state.stop?.();
		state.stopReplies?.();
		state.stopNeeds?.();
		// The shared options listener belongs to the student stage: it ends with it.
		stopClassOptions();
	},

	view(vnode) {
		const { attrs } = vnode;
		// (a view called on its own, as the tests do, has no state to write to)
		const state = (vnode.state ?? {}) as StageState;
		const status = lessonStatusOfMain(attrs.main);
		if (status === 'paused' || status === 'ended') {
			setStudentOffStage(status);
			const screen = renderState(attrs.main, status);
			if (screen) state.drewScreen = true;

			return screen;
		}
		// No student reaches any step without a name: the form comes before the step (Trello dZQmKXRY).
		// A connected lesson asks the full name as registered, or says the seat moved to another device.
		const gate = studentGateOf({
			connected: isConnectedLesson(attrs.main),
			user: getUserState().user,
			sub: classState.mySubscription,
			subLoaded: classState.mySubscriptionLoaded,
			reenter: gateMemory.reenter,
			needs: isNeedsGame(attrs.main),
		});
		if (gate !== 'none') {
			if (gate === 'seat-moved') {
				setStudentOffStage('seatMoved');
				state.drewScreen = true;

				return m(SeatMoved, { key: 'seat-moved' });
			}
			if (gate === 'registered') {
				setStudentOffStage('registeredGate');
				state.drewScreen = true;

				return m(RegisteredNameGate, { mainId: attrs.main.statementId, key: 'registered-gate' });
			}
			setStudentOffStage('nameGate');
			state.drewScreen = true;

			return m(NameGate, {
				mainId: attrs.main.statementId,
				needs: isNeedsGame(attrs.main),
				key: 'name-gate',
			});
		}
		if (isNeedsGame(attrs.main)) {
			// It ends the entry itself, once the class's step is on the screen.
			state.drewScreen = false;
			const NeedsStage = needsStage();

			return NeedsStage ? m(NeedsStage, { main: attrs.main, key: 'needs' }) : m(SplashLoader);
		}
		const plan = attrs.main.statementSettings?.lessonPlan;
		const step = lessonStepOf(plan);
		setStudentStage(step.key, { index: step.index, total: planStepKeys(plan).length });
		state.drewScreen = true;

		return m(STEP_COMPONENTS[step.key], { main: attrs.main, key: step.key });
	},
};
