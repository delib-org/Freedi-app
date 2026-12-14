import m from 'mithril';
import type { LessonStepKey, Statement } from '@freedi/shared-types';
import { lessonStepOf, planStepKeys } from '@/lib/lesson';
import { lessonStatusOfMain } from '@/lib/lessonCore';
import { AllProposalsStep } from './steps/AllProposalsStep';
import { setStudentStage } from '@/lib/studentStage';
import { classState, watchClass } from '@/lib/classroom/classState';
import { studentGateOf } from '@/lib/classroom/studentGate';
import { stopClassOptions } from '@/lib/classroom/classOptionsStore';
import { stopImpactEstimates, syncImpactEstimates } from '@/lib/classroom/impactEstimateStore';
import type { StudentGate } from '@/lib/classroom/studentGate';
import { gateMemory } from '@/lib/classroom/arrivalActions';
import { isConnectedLesson } from '@/lib/classroom/registrationLogic';
import { getCustomDisplayName } from '@/lib/store';
import { getUserState } from '@/lib/user';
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

/** What stands between this student and the lesson's steps (the name forms, a moved seat), or 'none'. */
export function stageGateOf(main: Statement): StudentGate {
	return studentGateOf({
		connected: isConnectedLesson(main),
		user: getUserState().user,
		deviceName: getCustomDisplayName(),
		sub: classState.mySubscription,
		subLoaded: classState.mySubscriptionLoaded,
		reenter: gateMemory.reenter,
	});
}

interface StageState {
	stop?: () => void;
	stopReplies?: () => void;
	removed?: boolean;
}

export interface StudentStageAttrs {
	main: Statement;
}

export const StudentStage: m.Component<StudentStageAttrs> = {
	oninit(vnode) {
		const state = vnode.state as StageState;
		// In a connected lesson nobody joins on their own: the name gate calls `classArriveByName`.
		state.stop = watchClass(vnode.attrs.main.statementId, 'student', {
			autoJoin: !isConnectedLesson(vnode.attrs.main),
		});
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

	onremove(vnode) {
		const state = vnode.state as StageState;
		state.removed = true;
		state.stop?.();
		state.stopReplies?.();
		// The shared options listener belongs to the student stage: it ends with it.
		stopClassOptions();
		stopImpactEstimates();
	},

	view({ attrs }) {
		const status = lessonStatusOfMain(attrs.main);
		if (status === 'paused' || status === 'ended') {
			setStudentStage(null);

			return renderState(attrs.main, status);
		}
		// No student reaches any step without a name: the form comes before the step (Trello dZQmKXRY).
		// A connected lesson asks the full name as registered, or says the seat moved to another device.
		const gate = stageGateOf(attrs.main);
		if (gate !== 'none') {
			setStudentStage(null);
			if (gate === 'seat-moved') return m(SeatMoved, { key: 'seat-moved' });
			if (gate === 'registered') {
				return m(RegisteredNameGate, { mainId: attrs.main.statementId, key: 'registered-gate' });
			}

			return m(NameGate, { mainId: attrs.main.statementId, key: 'name-gate' });
		}
		// The impact estimates of the lesson: no listener at all while the teacher has the feature off.
		syncImpactEstimates({
			main: attrs.main,
			role: 'student',
			uid: getUserState().user?.uid ?? null,
		});
		const plan = attrs.main.statementSettings?.lessonPlan;
		const step = lessonStepOf(plan);
		setStudentStage(step.key, { index: step.index, total: planStepKeys(plan).length });

		return m(STEP_COMPONENTS[step.key], { main: attrs.main, key: step.key });
	},
};
