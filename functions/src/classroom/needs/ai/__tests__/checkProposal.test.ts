import { buildCheckCacheKey, hashProposalText, type Coverage } from '../checkCache';
import { checkProposal, parseVerdicts, type CheckDeps, type CheckSettings } from '../checkProposal';
import { DeadlineError } from '../deadline';

jest.mock('../../../../utils/errorHandling', () => ({ logError: jest.fn() }));

const settings: CheckSettings = { model: 'test-model', effort: 'none', votes: 1 };
const input = {
	question: 'מה עושים?',
	proposalText: 'שמים את הטלפונים בארון.',
	needs: [
		{ needId: 'quiet', text: 'ללמוד בשקט' },
		{ needId: 'rest', text: 'לנוח' },
	],
	needsVersion: 1,
};
const answer = '{"n1":true,"n2":false}';
const depsWith = (callModel: jest.Mock, cache?: CheckDeps['cache']): CheckDeps => ({
	callModel,
	now: Date.now,
	cache,
});

describe('cache key', () => {
	const parts = { ...settings, proposalText: 'ארון נעול', needsVersion: 1, promptVersion: 'v1' };

	it('ignores spacing and final punctuation only', () => {
		expect(hashProposalText(' ארון  נעול. ')).toBe(hashProposalText('ארון נעול'));
		expect(hashProposalText('ארון לא נעול')).not.toBe(hashProposalText('ארון נעול'));
	});

	it.each([
		{ proposalText: 'ארון פתוח' },
		{ needsVersion: 2 },
		{ model: 'other' },
		{ effort: 'low' as const },
		{ votes: 3 },
		{ promptVersion: 'v2' },
	])('changes with %j', (change) => {
		expect(buildCheckCacheKey({ ...parts, ...change })).not.toBe(buildCheckCacheKey(parts));
	});
});

describe('parseVerdicts', () => {
	it.each(['x', '[]', 'null', '{"n1":true}', '{"n1":true,"n2":"no"}', '{"n1":true,"n3":true}'])(
		'refuses %s',
		(raw) => {
			expect(parseVerdicts(raw, ['n1', 'n2'])).toBeNull();
		},
	);

	it('refuses an extra key', () => {
		expect(parseVerdicts('{"n1":true,"n2":true,"note":true}', ['n1', 'n2'])).toBeNull();
	});
});

describe('checkProposal', () => {
	it('answers per need id and logs what is needed to judge it', async () => {
		const result = await checkProposal(
			input,
			settings,
			depsWith(jest.fn().mockResolvedValue(answer)),
		);
		expect(result).toMatchObject({
			ok: true,
			coverage: { quiet: 1, rest: 0 },
			log: { fromCache: false, metrics: { words: 4, answeredCount: 1 }, needs: input.needs },
		});
	});

	it('refuses an empty and a long proposal without a call', async () => {
		const callModel = jest.fn();
		const check = (proposalText: string): ReturnType<typeof checkProposal> =>
			checkProposal({ ...input, proposalText }, settings, depsWith(callModel));
		expect(await check(' ')).toMatchObject({ ok: false, reason: 'empty' });
		expect(await check(Array(46).fill('מילה').join(' '))).toMatchObject({ reason: 'too-long' });
		expect(callModel).not.toHaveBeenCalled();
	});

	it("counts words as the phone does and follows the plan's limit", async () => {
		const callModel = jest.fn().mockResolvedValue('{"n1":true,"n2":false}');
		const words = (count: number): string => Array(count).fill('מילה').join(' ');
		const check = (proposalText: string, maxWords?: number): ReturnType<typeof checkProposal> =>
			checkProposal({ ...input, proposalText, maxWords }, settings, depsWith(callModel));

		expect(await check(`${words(20)} – ${words(25)}`)).toMatchObject({ ok: true });
		expect(await check(words(60), 60)).toMatchObject({ ok: true });
		expect(await check(words(31), 30)).toMatchObject({ reason: 'too-long' });
	});

	it('asks the model once for the same text', async () => {
		const stored = new Map<string, Coverage>();
		const cache = {
			get: async (key: string) => stored.get(key) ?? null,
			set: async (key: string, coverage: Coverage) => void stored.set(key, coverage),
		};
		const callModel = jest.fn().mockResolvedValue(answer);
		const first = await checkProposal(input, settings, depsWith(callModel, cache));
		const again = await checkProposal(
			{ ...input, proposalText: 'שמים את  הטלפונים בארון' },
			settings,
			depsWith(callModel, cache),
		);
		expect(callModel).toHaveBeenCalledTimes(1);
		expect(first).toMatchObject({ ok: true, log: { fromCache: false } });
		expect(again).toMatchObject({
			ok: true,
			coverage: { quiet: 1, rest: 0 },
			log: { fromCache: true },
		});
	});

	it('still answers when the cache is down', async () => {
		const down = jest.fn().mockRejectedValue(new Error('down'));
		const deps = depsWith(jest.fn().mockResolvedValue(answer), { get: down, set: down });
		expect((await checkProposal(input, settings, deps)).ok).toBe(true);
	});

	it('retries once, then fails with the reason', async () => {
		const recovers = jest.fn().mockResolvedValueOnce('?').mockResolvedValueOnce(answer);
		expect((await checkProposal(input, settings, depsWith(recovers))).ok).toBe(true);
		const late = jest.fn().mockRejectedValue(new DeadlineError(1));
		expect(await checkProposal(input, settings, depsWith(late))).toMatchObject({
			ok: false,
			reason: 'timeout',
			log: { coverage: null },
		});
		expect(late).toHaveBeenCalledTimes(2);
	});

	it('takes the majority of three and counts the split needs', async () => {
		const callModel = jest
			.fn()
			.mockResolvedValueOnce('{"n1":true,"n2":true}')
			.mockResolvedValueOnce('{"n1":true,"n2":false}')
			.mockResolvedValueOnce('{"n1":true,"n2":false}');
		const result = await checkProposal(input, { ...settings, votes: 3 }, depsWith(callModel));
		expect(result).toMatchObject({
			ok: true,
			coverage: { quiet: 1, rest: 0 },
			log: { metrics: { splitVoteCount: 1 } },
		});
	});
});
