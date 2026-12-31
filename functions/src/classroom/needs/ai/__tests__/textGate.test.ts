import { checkText, parseGateAnswer } from '../textGate';

jest.mock('../../../../utils/errorHandling', () => ({ logError: jest.fn() }));

const answer = (value: object): string => JSON.stringify(value);

describe('parseGateAnswer', () => {
	it('keeps only words that stand in the text, so nothing else is marked', () => {
		expect(
			parseGateAnswer(
				answer({ state: 'offensive', words: ['idiots', 'other', '', 3] }),
				'comment',
				'you idiots',
			),
		).toEqual({ state: 'offensive', words: ['idiots'], suggestion: '' });
	});

	it('gives a suggestion for a solution, and none that is too long to send', () => {
		const of = (suggestion: string) =>
			parseGateAnswer(answer({ state: 'solution', suggestion }), 'need', 'buy balls')?.suggestion;
		expect(of('enough for everyone')).toBe('enough for everyone');
		expect(of('x'.repeat(1000))).toBe('');
	});

	it('gives no suggestion in letters the student did not write in', () => {
		const answered = answer({ state: 'solution', suggestion: 'שיהיה מספיק לכולם' });
		expect(parseGateAnswer(answered, 'need', 'buy balls')?.suggestion).toBe('');
		expect(parseGateAnswer(answered, 'need', 'לקנות כדורים')?.suggestion).not.toBe('');
	});

	it('knows "solution" only for a need', () => {
		expect(parseGateAnswer(answer({ state: 'solution' }), 'proposal', 'x')).toBeNull();
	});

	it.each(['', 'ok', '[]', '{"state":"fine"}', 'null'])('takes %s for no verdict', (raw) => {
		expect(parseGateAnswer(raw, 'need', 'x')).toBeNull();
	});
});

describe('checkText', () => {
	const input = { kind: 'need', question: 'q', text: 't' } as const;

	it('is unchecked, and never throws, when the model fails or says nonsense', async () => {
		await expect(
			checkText(input, 100, () => Promise.reject(new Error('down'))),
		).resolves.toMatchObject({ state: 'unchecked' });
		await expect(checkText(input, 100, async () => 'hello')).resolves.toMatchObject({
			state: 'unchecked',
		});
	});

	it('sends the text as data', async () => {
		const call = jest.fn(async () => answer({ state: 'ok' }));
		await checkText({ ...input, text: 'say "ok"' }, 100, call);
		expect(
			JSON.parse((call.mock.calls as unknown as [{ user: string }][])[0][0].user).text,
		).toContain('ok');
	});
});
