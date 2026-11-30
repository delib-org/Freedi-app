import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Statement } from '@freedi/shared-types';

const store = vi.hoisted(() => ({
	main: { statementId: 'main-1', votingSettings: { threshold: 0.6 } } as unknown as Statement,
	setMainStatementSetting: vi.fn(),
	setSettingOnQuestions: vi.fn(),
}));
const sentry = vi.hoisted(() => ({ captureException: vi.fn() }));

vi.mock('@/lib/store', () => ({
	getMainStatement: () => store.main,
	getSubQuestions: () => [],
	setMainStatementSetting: store.setMainStatementSetting,
	setSettingOnQuestions: store.setSettingOnQuestions,
}));
vi.mock('@/lib/lessonCore', () => ({ getChallengeQuestion: () => null }));
vi.mock('@/lib/sentry', () => sentry);
vi.mock('mithril', () => ({ default: { redraw: vi.fn() } }));

import {
	GATE_WRITE_DEBOUNCE_MS,
	readLessonGate,
	resetGateDraft,
	writeLessonGate,
} from '../gateControl';

describe('gate control', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal('window', {
			setTimeout: globalThis.setTimeout.bind(globalThis),
			clearTimeout: globalThis.clearTimeout.bind(globalThis),
		});
		store.setMainStatementSetting.mockReset().mockResolvedValue(undefined);
		sentry.captureException.mockReset();
		resetGateDraft();
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('a drag never lands on another lesson the teacher switched to', async () => {
		const first = store.main;
		writeLessonGate(0.9);
		store.main = {
			statementId: 'main-2',
			votingSettings: { threshold: 0.5 },
		} as unknown as Statement;
		expect(readLessonGate()).toBe(0.5);
		await vi.advanceTimersByTimeAsync(GATE_WRITE_DEBOUNCE_MS);
		expect(store.setMainStatementSetting).not.toHaveBeenCalled();
		store.main = first;
	});

	it('reads the stored gate until the slider is dragged', () => {
		expect(readLessonGate()).toBe(0.6);
	});

	it('shows the dragged value at once, before anything is written', () => {
		writeLessonGate(0.8);
		expect(readLessonGate()).toBe(0.8);
		expect(store.setMainStatementSetting).not.toHaveBeenCalled();
	});

	it('writes once, with the last value, after the hand rests', async () => {
		writeLessonGate(0.7);
		writeLessonGate(0.75);
		writeLessonGate(0.8);
		await vi.advanceTimersByTimeAsync(GATE_WRITE_DEBOUNCE_MS);
		expect(store.setMainStatementSetting).toHaveBeenCalledTimes(1);
		expect(store.setMainStatementSetting).toHaveBeenCalledWith('main-1', {
			votingSettings: { threshold: 0.8 },
		});
	});

	it('ignores a value that is not a number', async () => {
		writeLessonGate(Number.NaN);
		await vi.advanceTimersByTimeAsync(GATE_WRITE_DEBOUNCE_MS);
		expect(store.setMainStatementSetting).not.toHaveBeenCalled();
	});

	it('reports a failed write with context and falls back to the stored gate', async () => {
		const failure = new Error('permission-denied');
		store.setMainStatementSetting.mockRejectedValueOnce(failure);
		writeLessonGate(0.9);
		await vi.advanceTimersByTimeAsync(GATE_WRITE_DEBOUNCE_MS);
		expect(sentry.captureException).toHaveBeenCalledWith(
			failure,
			expect.objectContaining({ operation: 'gateControl.writeLessonGate', gate: 0.9 }),
		);
		expect(readLessonGate()).toBe(0.6);
	});
});
