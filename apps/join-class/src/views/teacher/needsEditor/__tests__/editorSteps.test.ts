import { READINESS_GAP } from '@freedi/shared-types';
import { describe, expect, it } from 'vitest';
import {
	EDITOR_STEPS,
	firstStep,
	stepBeside,
	stepOfGap,
	stepsMissing,
	targetOf,
} from '../editorSteps';

describe('where a missing thing is filled in', () => {
	it('is one of the steps, for everything but the name', () => {
		expect(stepOfGap('question')).toBe('question');
		expect(stepOfGap('sideQuestion')).toBe('sides');
		expect(stepOfGap('sideAClaim')).toBe('sides');
		expect(stepOfGap('sideBClaim')).toBe('sides');
		expect(stepOfGap('video1')).toBe('video');
		expect(stepOfGap('guidingQuestions')).toBe('questions');
		expect(stepOfGap('planName')).toBeNull();
	});

	it('marks each step that lacks something once', () => {
		expect([...stepsMissing(['planName', 'sideAClaim', 'sideBClaim', 'video1'])]).toEqual([
			'sides',
			'video',
		]);
	});
});

describe('where a link leads', () => {
	it('leads every missing thing of the editor to its step and its field', () => {
		for (const gap of Object.values(READINESS_GAP).filter((one) => one !== 'planName')) {
			expect(targetOf(gap)).toEqual({ step: stepOfGap(gap), field: gap });
		}
	});

	it('leads a step name to the step', () => {
		expect(targetOf('sides')).toEqual({ step: 'sides', field: null });
		expect(targetOf('times')).toEqual({ step: 'times', field: null });
	});

	it('still follows the names links had before', () => {
		expect(targetOf('challenge')).toEqual({ step: 'question', field: 'question' });
		for (const old of ['rules', 'steps', 'look']) expect(targetOf(old)?.step).toBe('times');
	});

	it('leads nowhere for a name it does not know', () => {
		expect(targetOf('')).toBeNull();
		expect(targetOf('talk')).toBeNull();
		expect(targetOf('planName')).toBeNull();
	});
});

describe('moving between the steps', () => {
	it('opens on the first thing left to do, or on the first step', () => {
		expect(firstStep(['sideBClaim', 'video1'])).toBe('sides');
		expect(firstStep([])).toBe('question');
	});

	it('goes one step at a time, and stops at both ends', () => {
		expect(stepBeside('question', -1)).toBeNull();
		expect(stepBeside('question', 1)).toBe('sides');
		expect(stepBeside('video', 1)).toBe('questions');
		expect(EDITOR_STEPS[EDITOR_STEPS.length - 1]).toBe('times');
		expect(stepBeside('times', 1)).toBeNull();
	});
});
