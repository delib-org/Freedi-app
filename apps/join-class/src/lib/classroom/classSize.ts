import { EvaluationUI, type ClassGameSnapshot, type Statement } from '@freedi/shared-types';

/**
 * How many students are in the class (N), the field scoring reads as
 * `evaluationSettings.targetPopulation`. The lesson holds the declared value
 * and each of its questions carries a copy (`createSubQuestion` copies it from
 * the lesson). The teacher types it per lesson; the goal (`DEFAULT_GATE`) is
 * unchanged.
 */

/** Used when the teacher leaves the number empty (or types something that is not one). */
export const DEFAULT_CLASS_SIZE = 40;

/**
 * recalculateIndices may run up to 300 s on the server; the Firebase SDK gives up
 * after 70 s by default and would show a false failure for a large question.
 */
export const RECALCULATE_TIMEOUT_MS = 310_000;

/**
 * How many questions are rescored at once. A lesson has a handful, each rescore is
 * heavy on the server, so a small cap: faster than one by one, never a flood.
 */
export const RECALCULATE_CONCURRENCY = 3;

/** A positive whole number, or undefined when the input does not name one. */
function positiveWhole(raw: unknown): number | undefined {
	const value = typeof raw === 'string' ? parseInt(raw, 10) : raw;
	if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
	const whole = Math.floor(value);

	return whole >= 1 ? whole : undefined;
}

/** More than any class; keeps a slip of the finger out of the plan. */
export const MAX_PLANNED_CLASS_SIZE = 500;

/** How many students a game was planned for; the default while the teacher has not said. */
export function plannedClassSize(settings: ClassGameSnapshot['settings']): number {
	return Math.min(MAX_PLANNED_CLASS_SIZE, parseClassSize(settings.classSize));
}

/** What the teacher's input means: empty, 0, negative or not a number all mean the default. */
export function parseClassSize(raw: unknown): number {
	return positiveWhole(raw) ?? DEFAULT_CLASS_SIZE;
}

/** The N a lesson or question already carries; undefined for an open-population lesson. */
export function storedClassSize(statement: Statement | null | undefined): number | undefined {
	return positiveWhole(statement?.evaluationSettings?.targetPopulation);
}

/** The N a lesson or question counts with: its own number, or the default when it has none. */
export function classSizeOf(statement: Statement | null | undefined): number {
	return storedClassSize(statement) ?? DEFAULT_CLASS_SIZE;
}

/**
 * The fields to merge onto the lesson and each question. Never 0 or null.
 * `evaluationSettings.evaluationUI` is required by the Statement schema that
 * the functions triggers parse with, so a map we create gets the value every
 * reader already assumes when it is absent ('suggestions'). An existing
 * evaluationUI is never overwritten (`hasEvaluationUI`).
 */
export function classSizePatch(
	size: number,
	hasEvaluationUI = true,
): { evaluationSettings: { targetPopulation: number; evaluationUI?: EvaluationUI } } {
	return {
		evaluationSettings: {
			targetPopulation: parseClassSize(size),
			...(hasEvaluationUI ? {} : { evaluationUI: EvaluationUI.suggestions }),
		},
	};
}
