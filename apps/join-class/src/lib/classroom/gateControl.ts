import m from 'mithril';
import {
	getMainStatement,
	getSubQuestions,
	setMainStatementSetting,
	setSettingOnQuestions,
} from '@/lib/store';
import { getChallengeQuestion } from '@/lib/lessonCore';
import { gateOf } from '@/lib/classroom/classSettings';
import { GATE_STEP } from '@/lib/classroom/gateScale';
import { captureException } from '@/lib/sentry';

/**
 * The lesson's gate, as the teacher moves it from the slider on the gate board (Trello OM3NH29f).
 * It is the same field the engine, the console, the projector and the student
 * summary read: `votingSettings.threshold` (challenge question, else the main
 * statement, else DEFAULT_GATE). Writing it on the main statement moves the
 * line for the whole lesson; if the challenge question carries its own value
 * (it wins when reading) that one is moved too, so the slider never goes stale.
 * Every reader gets the new value through the live main-statement / questions
 * listeners, so the projector and the phones follow at once.
 */

export const GATE_WRITE_DEBOUNCE_MS = 300;

let writeTimer: number | null = null;

/** The value the slider is dragged to, shown until the snapshot catches up. */
let draft: number | null = null;
/** The lesson the draft belongs to: a draft never follows the teacher into another lesson. */
let draftFor: string | null = null;

export function readLessonGate(): number {
	const main = getMainStatement();
	const stored = gateOf(getChallengeQuestion(getSubQuestions()), main);
	if (draft !== null && draftFor !== main?.statementId) resetGateDraft();
	if (draft !== null && Math.abs(draft - stored) < GATE_STEP / 2) draft = null;

	return draft ?? stored;
}

/** Drop the optimistic value (a write failed) so the slider shows what is stored. */
export function resetGateDraft(): void {
	draft = null;
	draftFor = null;
}

/** Writes on the lesson the drag started in; if the teacher has moved on, nothing is written. */
async function writeGateNow(value: number, mainId: string): Promise<void> {
	const main = getMainStatement();
	if (!main || main.statementId !== mainId) {
		resetGateDraft();

		return;
	}
	const patch = { votingSettings: { threshold: value } };
	await setMainStatementSetting(main.statementId, patch as Partial<typeof main>);
	const challenge = getChallengeQuestion(getSubQuestions());
	if (challenge && typeof challenge.votingSettings?.threshold === 'number') {
		await setSettingOnQuestions([challenge.statementId], patch as Partial<typeof challenge>);
	}
}

/**
 * Debounced write for a dragged slider: the screen follows the drag at once (the draft), one write goes out
 * when the hand rests. A failed write is reported and the slider falls back to the stored value.
 */
export function writeLessonGate(value: number): void {
	if (!Number.isFinite(value)) return;
	const mainId = getMainStatement()?.statementId;
	if (!mainId) return;
	draft = value;
	draftFor = mainId;
	if (writeTimer !== null) window.clearTimeout(writeTimer);
	writeTimer = window.setTimeout(() => {
		writeTimer = null;
		writeGateNow(value, mainId).catch((error: unknown) => {
			resetGateDraft();
			captureException(error, {
				operation: 'gateControl.writeLessonGate',
				mainId,
				gate: value,
			});
			m.redraw();
		});
	}, GATE_WRITE_DEBOUNCE_MS);
}
