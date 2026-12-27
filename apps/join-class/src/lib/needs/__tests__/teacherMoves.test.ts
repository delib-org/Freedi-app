import { describe, expect, it } from 'vitest';
import { NEEDS_REFUSAL, NEEDS_STEP_KEY, idleClock, stopClock } from '@freedi/shared-types';
import { en as teacherWords } from '@/lib/__tests__/allWords';
import {
	backNoteKey,
	bodyKey,
	clockButtonOf,
	primaryOf,
	refusalKey,
	skipToResultsOf,
} from '../teacherMoves';
import { FIXTURE_NOW, gameAt, questionsGameAt } from './gameFixture';

describe('primaryOf: the one big button', () => {
	it('starts the game, and after that opens the next step', () => {
		expect(primaryOf(gameAt(0, 0, { clock: idleClock() })).move).toBe('start');
		expect(primaryOf(gameAt(0, 1))).toEqual({ move: 'next', labelKey: 'needs.bar.next' });
		expect(primaryOf(gameAt(2))).toEqual({ move: 'next', labelKey: 'needs.bar.next' });
	});

	it('mixes the needs after they are written, then opens the choice to the class', () => {
		expect(primaryOf(gameAt(4, 1)).labelKey).toBe('needs.bar.mix');
		expect(primaryOf(gameAt(5, 1))).toEqual({
			move: 'openPart',
			labelKey: 'needs.bar.open_pick',
		});
		expect(primaryOf(gameAt(5, 0)).waits).toBe(true);
		expect(primaryOf(gameAt(5, 2)).move).toBe('next');
	});

	it('goes on from a round to the writing, not to the next step', () => {
		for (const step of [4, 6]) {
			expect(primaryOf(gameAt(step, 0))).toEqual({
				move: 'openPart',
				labelKey: 'needs.bar.open_write',
			});
		}
	});

	it('goes round after round through the questions, then on to the next step', () => {
		const labels = [0, 1, 2, 3].map((part) => primaryOf(questionsGameAt(part)));
		expect(labels).toEqual([
			{ move: 'openPart', labelKey: 'needs.bar.open_talk' },
			{ move: 'openPart', labelKey: 'needs.bar.next_question' },
			{ move: 'openPart', labelKey: 'needs.bar.open_talk' },
			{ move: 'next', labelKey: 'needs.bar.next' },
		]);
	});

	it('ends the game at the last step', () => {
		expect(primaryOf(gameAt(8, 1)).move).toBe('end');
	});
});

describe('skipToResultsOf: too few proposals to compare', () => {
	it('offers the results step when Compare is next and was refused for too few proposals', () => {
		expect(skipToResultsOf(gameAt(6, 1), NEEDS_REFUSAL.tooFewProposals)).toBe(8);
	});

	it('offers nothing for another refusal, no refusal, or another step', () => {
		expect(skipToResultsOf(gameAt(6, 1), NEEDS_REFUSAL.noGroups)).toBeNull();
		expect(skipToResultsOf(gameAt(6, 1), null)).toBeNull();
		expect(skipToResultsOf(gameAt(3), NEEDS_REFUSAL.tooFewProposals)).toBeNull();
	});
});

describe('clockButtonOf', () => {
	it('stops a running clock, runs a stopped one, and is not there without a clock', () => {
		const running = gameAt(2);
		expect(clockButtonOf(running)).toBe('stop');
		const clock = stopClock(running.clock, FIXTURE_NOW);
		expect(clockButtonOf({ ...running, clock })).toBe('run');
		expect(clockButtonOf(gameAt(5, 0, { clock: idleClock() }))).toBeNull();
		expect(clockButtonOf({ ...running, status: 'paused' })).toBeNull();
	});
});

describe('the words of the step card', () => {
	it('every step has a description and a line about going back', () => {
		for (const key of Object.values(NEEDS_STEP_KEY)) {
			expect(teacherWords[bodyKey(key) ?? '']).toBeTruthy();
			expect(teacherWords[backNoteKey(key)]).toBeTruthy();
		}
		expect(bodyKey('budget')).toBeNull();
	});
});

describe('refusalKey', () => {
	it('has words for each reason a step is closed, and a general line for the rest', () => {
		expect(refusalKey('no-groups')).toBe('needs.refusal.no_groups');
		expect(refusalKey('no-class-needs')).toBe('needs.refusal.no_class_needs');
		expect(refusalKey('too-few-proposals')).toBe('needs.refusal.too_few_proposals');
		expect(refusalKey('no-comparison')).toBe('needs.refusal.no_comparison');
		expect(refusalKey('something-new')).toBe('needs.refusal.other');
	});
});
