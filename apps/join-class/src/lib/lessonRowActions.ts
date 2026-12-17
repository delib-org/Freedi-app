import { Collections } from '@freedi/shared-types';
import type { LessonStatusAction, Statement } from '@freedi/shared-types';
import { db, doc, getDoc } from './firebase';
import { classSetLessonStatus } from './classroom/api';
import type { ClassLessonEntry } from './joinSubscriptions';
import {
	FIRST_LESSON_STEP_INDEX,
	lessonStatusOfMain,
	planStepKeys,
	planStepMove,
	stepFollowMePath,
} from './lessonCore';
import { lessonRemovable } from './removalTargets';
import { setMainStatementSetting, setPowerFollowMe } from './store';

/**
 * What a teacher can do to one lesson from a list, without opening its console
 * (docs/ia/join-class-teacher-home.md 14). Only the moves the lesson's state allows are offered.
 * Pause and resume are the console's own status callable; "start again" is the console's "go back
 * to a step" aimed at the first step, so everything the students did is kept.
 */

export type LessonRowAction = 'pause' | 'resume' | 'restart' | 'archive';

type ActionState = Pick<ClassLessonEntry, 'status' | 'stepIndex'>;

function started(entry: ActionState): boolean {
	return entry.status !== 'live' || entry.stepIndex > FIRST_LESSON_STEP_INDEX;
}

/** The actions a row offers, in the order they are drawn. */
export function lessonRowActionsOf(entry: ActionState): LessonRowAction[] {
	const actions: LessonRowAction[] = [];
	if (entry.status === 'paused') actions.push('resume');
	else if (entry.status === 'live' && started(entry)) actions.push('pause');
	if (started(entry)) actions.push('restart');
	if (lessonRemovable(entry)) actions.push('archive');

	return actions;
}

export function pauseLesson(mainId: string): Promise<unknown> {
	return classSetLessonStatus({ mainId, action: 'pause' });
}

export function resumeLesson(mainId: string): Promise<unknown> {
	return classSetLessonStatus({ mainId, action: 'resume' });
}

/** The status move a standing lesson needs before its steps can move again. */
export function wakeActionOf(status: ActionState['status']): LessonStatusAction | null {
	if (status === 'paused') return 'resume';
	if (status === 'ended') return 'reopen';

	return null;
}

/**
 * Back to the first step, live. A paused lesson is resumed and an ended one reopened first
 * (steps do not move while a lesson stands); then the step and the follow-me path are written
 * the way the console writes them.
 */
export async function restartLesson(mainId: string): Promise<void> {
	const snap = await getDoc(doc(db, Collections.statements, mainId));
	if (!snap.exists()) throw new Error('The lesson is gone');
	const main = snap.data() as Statement;
	const status = lessonStatusOfMain(main);
	const wake = wakeActionOf(status);
	if (wake) await classSetLessonStatus({ mainId, action: wake });
	const steps = planStepKeys(main.statementSettings?.lessonPlan);
	const movedFrom = wake ? 'live' : status;
	await setMainStatementSetting(mainId, {
		statementSettings: {
			lessonPlan: planStepMove(FIRST_LESSON_STEP_INDEX, movedFrom, Date.now(), steps),
		},
	});
	await setPowerFollowMe(mainId, stepFollowMePath(mainId, steps[FIRST_LESSON_STEP_INDEX]));
}
