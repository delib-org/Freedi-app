import { isCloseToReplacing, isEligibleToReplace, nextReplacementState, ResearchReplacementState, stableDays } from '../researchReplacement';

const DAY = 24 * 60 * 60 * 1000;
const found = (day: number, change: Partial<ResearchReplacementState> = {}) => ({
	paragraphId: 'p', documentId: 'd', currentId: 'p', currentText: 'T', candidateId: 'o', probability: 0.95, blocks: [],
	newestProposalAt: 1, conditions: 'c', updatedAt: day * DAY, ...change,
});
const run = (...steps: Array<ReturnType<typeof found>>): ResearchReplacementState =>
	steps.reduce<ResearchReplacementState | undefined>((state, step) => nextReplacementState(state, step), undefined) as ResearchReplacementState;

describe('the waiting period', () => {
	it('runs with time alone, with no new event', () => {
		const state = run(found(0));
		expect(isEligibleToReplace(state, 7, 6.9 * DAY)).toBe(false);
		expect(isEligibleToReplace(state, 7, 7 * DAY)).toBe(true);
	});

	it('adds up over events that change nothing', () => {
		expect(stableDays(run(found(0), found(3), found(5)), 6 * DAY)).toBe(6);
	});

	it.each(['waitingProposed', 'waitingCurrent', 'scoring', 'frozen'] as const)('pauses and continues: %s', (block) => {
		const paused = run(found(0), found(3, { blocks: [block] }));
		expect(stableDays(paused, 50 * DAY)).toBe(3);
		expect(isEligibleToReplace(paused, 1, 50 * DAY)).toBe(false);
		expect(isCloseToReplacing(paused)).toBe(true);
		expect(stableDays(nextReplacementState(paused, found(50)), 52 * DAY)).toBe(5);
	});

	it.each<[string, Partial<ResearchReplacementState>]>([
		['the lead changed', { candidateId: 'o2' }],
		['there is no lead', { candidateId: null, blocks: ['noLeader'] }],
		['it is no longer clear', { blocks: ['notClear'] }],
		['it lost its survived critique', { blocks: ['notTested', 'waitingProposed'] }],
		['the current text changed', { currentId: 'x' }],
		['the text was edited', { currentText: 'U' }],
		['the values changed', { conditions: 'other' }],
		['a new wording was proposed', { newestProposalAt: 2 }],
	])('starts again when %s', (_why, change) => {
		const state = run(found(0), found(5, change));
		expect(stableDays(state, 5 * DAY)).toBe(0);
	});

	it('ignores a clock that went back', () => {
		expect(stableDays(run(found(5)), 4 * DAY)).toBe(0);
	});
});
