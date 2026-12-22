import { NEEDS_RAW_NEED_MAX_CHARS } from '@freedi/shared-types';
import { mixNeeds, prepareRawNeeds, type MixDeps } from '../mixNeeds';
import { DeadlineError } from '../deadline';

jest.mock('../../../../utils/errorHandling', () => ({ logError: jest.fn() }));

const settings = { model: 'test-model', effort: 'low' as const };
const input = {
	question: 'מה עושים?',
	needsCount: 10,
	rawNeeds: [
		{ rawId: 'game--uid-dana', text: 'שקט בשיעור' },
		{ rawId: 'game--uid-omer', text: ' שקט  בשיעור! ' },
		{ rawId: 'game--uid-noa', text: 'לנוח בהפסקה' },
		{ rawId: 'game--uid-gal', text: '   ' },
	],
};
const goodAnswer = JSON.stringify({
	unassigned: [],
	groups: [
		{ id: 'g1', label: 'שקט', ids: ['r1'] },
		{ id: 'g2', label: 'מנוחה', ids: ['r2'] },
	],
	joins: [],
	needs: [
		{ text: 'ללמוד בשקט', groups: ['g1'] },
		{ text: 'לנוח בהפסקה', groups: ['g2'] },
	],
});

function depsWith(callModel: jest.Mock, overrides: Partial<MixDeps> = {}): MixDeps {
	return {
		callModel,
		checkLanguage: jest.fn().mockResolvedValue('clean'),
		now: Date.now,
		...overrides,
	};
}

describe('prepareRawNeeds', () => {
	it('joins exact duplicates, keeps their count and sets empty ones aside', () => {
		const { items, rawIdsOf, emptyRawIds } = prepareRawNeeds(input.rawNeeds);
		expect(items).toEqual([
			{ itemId: 'r1', text: 'שקט בשיעור', count: 2 },
			{ itemId: 'r2', text: 'לנוח בהפסקה', count: 1 },
		]);
		expect(rawIdsOf.get('r1')).toEqual(['game--uid-dana', 'game--uid-omer']);
		expect(emptyRawIds).toEqual(['game--uid-gal']);
	});

	it('caps a long sentence', () => {
		const { items } = prepareRawNeeds([{ rawId: 'a', text: 'א'.repeat(500) }]);
		expect(items[0].text).toHaveLength(NEEDS_RAW_NEED_MAX_CHARS);
	});
});

describe('mixNeeds', () => {
	it('maps every raw id back and asks for no more needs than there are sentences', async () => {
		const callModel = jest.fn().mockResolvedValue(goodAnswer);
		const result = await mixNeeds(input, settings, depsWith(callModel));
		expect(result).toMatchObject({
			ok: true,
			needs: [
				{ rawIds: ['game--uid-dana', 'game--uid-omer'], languageUnchecked: false },
				{ rawIds: ['game--uid-noa'] },
			],
			unassignedRawIds: ['game--uid-gal'],
			log: { targetCount: 2, attempts: [{ outcome: 'valid' }] },
		});
		expect(callModel.mock.calls[0][0].system).toContain('exactly 2 needs');
	});

	it('sends no raw id to the model and keeps none in the log', async () => {
		const callModel = jest.fn().mockResolvedValue(goodAnswer);
		const result = await mixNeeds(input, settings, depsWith(callModel));
		expect(JSON.stringify(callModel.mock.calls)).not.toContain('uid');
		expect(JSON.stringify(result.log)).not.toContain('uid');
	});

	it('retries once with the reasons of the refusal', async () => {
		const callModel = jest.fn().mockResolvedValueOnce('oops').mockResolvedValueOnce(goodAnswer);
		const result = await mixNeeds(input, settings, depsWith(callModel));
		expect(result.ok).toBe(true);
		expect(result.log.attempts.map((attempt) => attempt.outcome)).toEqual(['invalid', 'valid']);
		expect(callModel.mock.calls[1][0].user).toContain('not JSON of the requested shape');
	});

	it('refuses an offensive need and says so to the model', async () => {
		const callModel = jest.fn().mockResolvedValue(goodAnswer);
		const checkLanguage = jest.fn().mockResolvedValue('offensive');
		const result = await mixNeeds(input, settings, depsWith(callModel, { checkLanguage }));
		expect(result).toMatchObject({ ok: false, reason: 'invalid', log: { needs: [] } });
		expect(callModel.mock.calls[1][0].user).toContain('Need 1 contains offensive language');
	});

	it('publishes with a mark when the language check is down', async () => {
		const checkLanguage = jest.fn().mockRejectedValue(new Error('down'));
		const result = await mixNeeds(
			input,
			settings,
			depsWith(jest.fn().mockResolvedValue(goodAnswer), { checkLanguage }),
		);
		expect(result).toMatchObject({ ok: true, needs: [{ languageUnchecked: true }, {}] });
	});

	it.each([
		[new DeadlineError(1), 'timeout'],
		[new Error('500'), 'unavailable'],
	])('fails after two tries on %s', async (error, reason) => {
		const callModel = jest.fn().mockRejectedValue(error);
		expect(await mixNeeds(input, settings, depsWith(callModel))).toMatchObject({
			ok: false,
			reason,
		});
		expect(callModel).toHaveBeenCalledTimes(2);
	});

	it('does not call the model when nobody wrote anything', async () => {
		const callModel = jest.fn();
		const result = await mixNeeds({ ...input, rawNeeds: [] }, settings, depsWith(callModel));
		expect(result).toMatchObject({ ok: false, reason: 'no-raw-needs' });
		expect(callModel).not.toHaveBeenCalled();
	});
});
