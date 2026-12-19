import { Collections } from '@freedi/shared-types';
import type { LessonStatusAction, Statement } from '@freedi/shared-types';
import { db, doc, getDoc } from './firebase';
import { classSetLessonStatus } from './classroom/api';
import type { ClassLessonEntry } from './joinSubscriptions';
import {
	FIRST_LESSON_STEP_INDEX,
	lessonStatusOfMain,
	lessonStepOf,
	planStepKeys,
} from './lessonCore';
import { moveToStep } from './lessonStepMove';
import { lessonRemovable } from './removalTargets';

/**
 * What a teacher can do to one lesson from a list, without opening its console
 * (docs/ia/join-class-teacher-home.md 14). Only the moves the lesson's state allows are offered.
 * A live game can always be paused, even before its first step moves; a paused one is activated.
 * Pause and resume are the console's own status callable; "start again" is the console's own step
 * move (`moveToStep`) aimed at the first step, so everything the students did is kept.
 */

export type LessonRowAction = 'pause' | 'resume' | 'restart' | 'archive' | 'delete';

type ActionState = Pick<ClassLessonEntry, 'status' | 'stepIndex'>;

function started(entry: ActionState): boolean {
	return entry.status !== 'live' || entry.stepIndex > FIRST_LESSON_STEP_INDEX;
}

/** The actions a row offers, in the order they are drawn. Deleting is last, for who made the lesson. */
export function lessonRowActionsOf(entry: ActionState, mayDelete = false): LessonRowAction[] {
	const actions: LessonRowAction[] = [];
	if (entry.status === 'paused') actions.push('resume');
	else if (entry.status === 'live') actions.push('pause');
	if (started(entry)) actions.push('restart');
	if (lessonRemovable(entry)) actions.push('archive');
	if (mayDelete) actions.push('delete');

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
 * Back to the first step, live, the way the console moves a step (`moveToStep`).
 * The step is written first and the game woken second (a paused game resumed, an ended one
 * reopened), so a failure in between leaves a game that still stands, at step 1: never a live
 * game at its old step. A game left open to students turns live with the move itself.
 */
export async function restartLesson(mainId: string): Promise<void> {
	const snap = await getDoc(doc(db, Collections.statements, mainId));
	if (!snap.exists()) throw new Error('The lesson is gone');
	const main = snap.data() as Statement;
	const plan = main.statementSettings?.lessonPlan;
	const status = lessonStatusOfMain(main);
	await moveToStep({
		mainId,
		index: FIRST_LESSON_STEP_INDEX,
		status,
		steps: planStepKeys(plan),
		previousKey: lessonStepOf(plan).key,
	});
	const wake = wakeActionOf(status);
	if (wake) await classSetLessonStatus({ mainId, action: wake });
}
