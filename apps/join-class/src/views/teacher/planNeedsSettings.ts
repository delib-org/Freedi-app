import { needsRulesOf } from '@freedi/shared-types';
import type { ClassGameSnapshot, GameRules, QuestionsPlace } from '@freedi/shared-types';
import { runSave } from './planController';
import { resetNeedsSteps, saveNeedsRules, saveNeedsStep } from './planApi';
import { getGame } from './planSource';
import type { NeedsRulesPatch, StepPatch } from '@/lib/classroom/needsSnapshotEdit';

/**
 * The needs game's rules and step lengths on the plan screen: the value shown is the one in the
 * game's snapshot (an edit is shown at once, `editGame`), and a change is saved through the same
 * path and error line as every other plan field.
 */

export const RULES_KEY = 'needs:rules';
export const CLASS_SIZE_KEY = 'needs:classSize';
export const QUESTION_ROUNDS_KEY = 'needs:questionRounds';
export const STEPS_KEY = 'needs:steps';
export const stepKey = (key: string): string => `needs:step:${key}`;

const EMPTY: ClassGameSnapshot = { questions: [], paragraphs: [], introVideos: [], settings: {} };

/** The snapshot on screen (an empty one before the game has loaded). */
export function snapshotShown(): ClassGameSnapshot {
	return getGame()?.snapshot ?? EMPTY;
}

/** The rules as the game will run them (bounds applied). */
export function rulesShown(): GameRules {
	return needsRulesOf(snapshotShown().settings);
}

export function commitRules(patch: NeedsRulesPatch): void {
	runSave(RULES_KEY, 'save game rules', () => saveNeedsRules(patch));
}

export function commitClassSize(classSize: number): void {
	runSave(CLASS_SIZE_KEY, 'save class size', () => saveNeedsRules({ classSize }));
}

export function commitQuestionRounds(questionRounds: number): void {
	runSave(QUESTION_ROUNDS_KEY, 'save question rounds', () => saveNeedsRules({ questionRounds }));
}

export function commitQuestionsPlace(questionsPlace: QuestionsPlace): void {
	runSave(QUESTION_ROUNDS_KEY, 'save questions place', () => saveNeedsRules({ questionsPlace }));
}

export function commitStep(key: string, patch: StepPatch): void {
	runSave(stepKey(key), 'save step', () => saveNeedsStep(key, patch));
}

export function commitSpeakSeconds(seconds: number): void {
	runSave(STEPS_KEY, 'save speaking time', () => saveNeedsRules({ speakSeconds: seconds }));
}

export function commitStepsReset(): void {
	runSave(STEPS_KEY, 'reset step lengths', () => resetNeedsSteps());
}
