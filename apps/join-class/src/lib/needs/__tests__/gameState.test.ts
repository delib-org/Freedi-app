import { describe, expect, it } from 'vitest';
import { NEEDS_STEP_KEY, idleClock, startClock } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import {
	hasFailedWork,
	isBeforeStart,
	isLastStep,
	partAt,
	progressOf,
	stepAt,
	stepNameKey,
	stepSeconds,
} from '../gameState';
import { isNeedsGame } from '../kind';
import { gameAt } from './gameFixture';

describe('isNeedsGame', () => {
	it('reads the kind from the lesson, and says no to every other lesson', () => {
		const lesson = (classGameKind?: string): Statement =>
			({ statementSettings: { classGameKind } }) as unknown as Statement;
		expect(isNeedsGame(lesson('needs'))).toBe(true);
		expect(isNeedsGame(lesson('budget'))).toBe(false);
		expect(isNeedsGame(lesson())).toBe(false);
		expect(isNeedsGame(null)).toBe(false);
	});
});

describe('where the class is', () => {
	it('reads the step, the part and "step n of 9"', () => {
		const game = gameAt(4, 1);
		expect(stepAt(game)?.key).toBe('needs');
		expect(partAt(game)?.key).toBe('write');
		expect(progressOf(game)).toEqual({ n: 5, total: 9 });
		expect(stepAt(gameAt(12))).toBeNull();
	});

	it('knows the wait before the teacher’s first press', () => {
		expect(isBeforeStart(gameAt(0, 0, { clock: idleClock() }))).toBe(true);
		expect(isBeforeStart(gameAt(0, 1, { clock: startClock(1000, 0) }))).toBe(false);
		// The server at work in a later step has an idle clock too.
		expect(isBeforeStart(gameAt(5, 0, { clock: idleClock() }))).toBe(false);
	});

	it('knows the last step, the length of a step and work that failed', () => {
		expect(isLastStep(gameAt(8))).toBe(true);
		expect(isLastStep(gameAt(7))).toBe(false);
		expect(stepSeconds(gameAt(4).plan.steps[4])).toBe(270);
		expect(hasFailedWork(gameAt(5))).toBe(false);
		const work = { key: 'needsPick.mixing', status: 'failed', startedAt: 0, attempt: 2 };
		expect(hasFailedWork(gameAt(5, 0, { work }))).toBe(true);
	});

	it('names every step of the plan', () => {
		for (const key of Object.values(NEEDS_STEP_KEY)) {
			expect(stepNameKey(key)).not.toBe('needs.kind_name');
		}
	});
});
