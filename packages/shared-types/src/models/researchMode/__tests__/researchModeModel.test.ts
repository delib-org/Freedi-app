jest.unmock('valibot'); // the setup file mocks it; these tests need real validation

import { parse, safeParse } from 'valibot';
import { StatementSchema } from '../../statement/StatementTypes';
import {
	DEFAULT_RESEARCH_MODE_ADVANCED,
	isResearchModeOn,
	mergeResearchModeSettings,
	ResearchScoreSchema,
	resolveResearchModeAdvanced,
} from '../researchModeModel';

const score = {
	alpha: 2, beta: 2, mean: 0.5, ciLow: 0.2, ciHigh: 0.8, evidenceMass: 0,
	pendingCount: 0, evaluation: 0, combined: 0, modelVersion: 'beta-evidence-v2',
};

describe('isResearchModeOn', () => {
	it.each([undefined, null, {}, { researchMode: false }, { researchMode: 'true' }, { researchMode: 1 }])(
		'is off for %p',
		(settings) => expect(isResearchModeOn(settings)).toBe(false),
	);

	it('is on only for true', () => expect(isResearchModeOn({ researchMode: true })).toBe(true));
});

describe('mergeResearchModeSettings', () => {
	it('adds nothing when the mode was never used', () => {
		expect(mergeResearchModeSettings(undefined)).toEqual({});
		expect(mergeResearchModeSettings({ allowComments: true }, { isPublic: true })).toEqual({});
	});

	it('turns on, stays on through unrelated saves, and turns off', () => {
		const on = mergeResearchModeSettings({}, { researchMode: true });
		expect(on).toEqual({ researchMode: true });
		expect(mergeResearchModeSettings(on, { isPublic: false })).toEqual({ researchMode: true });
		expect(mergeResearchModeSettings(on, { researchMode: false })).toEqual({ researchMode: false });
	});

	it('ignores a value that is not a boolean', () => {
		expect(mergeResearchModeSettings({ researchMode: true }, { researchMode: 'no' })).toEqual({
			researchMode: true,
		});
		expect(mergeResearchModeSettings({}, { researchMode: 'yes' })).toEqual({});
	});

	it('keeps advanced values when the mode is turned off', () => {
		const stored = { researchMode: true, researchModeAdvanced: { ...DEFAULT_RESEARCH_MODE_ADVANCED, refutationWeight: 6 } };
		expect(mergeResearchModeSettings(stored, { researchMode: false }).researchModeAdvanced?.refutationWeight).toBe(6);
	});
});

describe('resolveResearchModeAdvanced', () => {
	it('falls back per value when missing or out of range', () => {
		expect(resolveResearchModeAdvanced(undefined)).toEqual(DEFAULT_RESEARCH_MODE_ADVANCED);
		expect(
			resolveResearchModeAdvanced({ refutationWeight: 6, waitingPeriodDays: 0, closureThreshold: NaN }),
		).toEqual({ ...DEFAULT_RESEARCH_MODE_ADVANCED, refutationWeight: 6 });
	});

	it('refuses part of a day', () => {
		expect(resolveResearchModeAdvanced({ waitingPeriodDays: 7.5 }).waitingPeriodDays).toBe(7);
	});

	it('keeps the stored values a partial or invalid save does not replace', () => {
		const stored = { researchModeAdvanced: { refutationWeight: 6, waitingPeriodDays: 14, closureThreshold: 0.8 } };
		expect(
			mergeResearchModeSettings(stored, {
				researchModeAdvanced: { waitingPeriodDays: 10, closureThreshold: 999 },
			}).researchModeAdvanced,
		).toEqual({ refutationWeight: 6, waitingPeriodDays: 10, closureThreshold: 0.8 });
	});

	it('does not change the defaults object', () => {
		resolveResearchModeAdvanced({ refutationWeight: 9 });
		expect(DEFAULT_RESEARCH_MODE_ADVANCED.refutationWeight).toBe(4);
	});
});

describe('statement fields', () => {
	it('are optional, so an old statement still validates on them', () => {
		expect(safeParse(StatementSchema.entries.researchScore, undefined).success).toBe(true);
		expect(safeParse(StatementSchema.entries.researchValidity, undefined).success).toBe(true);
	});

	it('accept a full score and reject a partial one', () => {
		expect(parse(ResearchScoreSchema, score)).toEqual(score);
		expect(safeParse(ResearchScoreSchema, { alpha: 2 }).success).toBe(false);
	});
});
