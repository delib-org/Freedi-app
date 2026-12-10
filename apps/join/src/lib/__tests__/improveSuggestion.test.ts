import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Statement } from '@freedi/shared-types';

const firebaseAuth = vi.hoisted(() => ({
	auth: {
		authStateReady: async () => undefined,
		currentUser: { getIdToken: async () => 'id-token' } as {
			getIdToken: () => Promise<string>;
		} | null,
	},
}));
vi.mock('@/lib/firebase', () => firebaseAuth);
const logErrorMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/logError', () => ({ logError: logErrorMock }));

import {
	messageToCommentContent,
	buildImprovePayload,
	composeDraftText,
	requestImprovedDraft,
	requestPhrasingHelp,
	PHRASING_REQUEST_TIMEOUT_MS,
} from '../improveSuggestion';

describe('requestImprovedDraft', () => {
	const signedIn = firebaseAuth.auth.currentUser;

	afterEach(() => {
		firebaseAuth.auth.currentUser = signedIn;
		vi.unstubAllGlobals();
	});

	it('sends the ID token, including for anonymous participants', async () => {
		const fetchMock = vi.fn(async () => ({
			ok: true,
			json: async () => ({ improvedTitle: 'Better' }),
		}));
		vi.stubGlobal('fetch', fetchMock);

		await requestImprovedDraft({} as Parameters<typeof requestImprovedDraft>[0]);

		const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
		expect((init.headers as Record<string, string>).Authorization).toBe('Bearer id-token');
	});

	it('fails rather than calling the function with no user', async () => {
		firebaseAuth.auth.currentUser = null;
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);

		await expect(
			requestImprovedDraft({} as Parameters<typeof requestImprovedDraft>[0]),
		).rejects.toThrow('signed-in');
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

function fakeStatement(overrides: Partial<Statement>): Statement {
	return { statementId: 'id', statement: '', description: '', ...overrides } as Statement;
}

describe('messageToCommentContent', () => {
	it('returns the title line for a single-line message', () => {
		const msg = fakeStatement({ statement: 'Great idea', description: '' });
		expect(messageToCommentContent(msg)).toBe('Great idea');
	});

	it("splits multi-paragraph bodies on the server's ' | ' join", () => {
		const msg = fakeStatement({
			statement: 'Two points',
			description: 'First point | Second point',
		});
		expect(messageToCommentContent(msg)).toBe('Two points\nFirst point\nSecond point');
	});

	it('drops empty fragments', () => {
		const msg = fakeStatement({ statement: 'Title', description: ' |  | Body' });
		expect(messageToCommentContent(msg)).toBe('Title\nBody');
	});
});

describe('buildImprovePayload', () => {
	const option = fakeStatement({ statementId: 'opt1', statement: 'My suggestion' });
	const question = fakeStatement({
		statementId: 'q1',
		statement: 'How to improve the park?',
		description: 'Context here',
	});

	it('joins paragraph children into the description with newlines', () => {
		const paragraphs = [
			fakeStatement({ statement: 'Para one' }),
			fakeStatement({ statement: 'Para two' }),
		];
		const payload = buildImprovePayload(option, paragraphs, question, []);
		expect(payload.title).toBe('My suggestion');
		expect(payload.description).toBe('Para one\nPara two');
		expect(payload.parentTitle).toBe('How to improve the park?');
		expect(payload.parentDescription).toBe('Context here');
	});

	it('omits the description when there are no paragraph children', () => {
		const payload = buildImprovePayload(option, null, question, []);
		expect(payload.description).toBeUndefined();
	});

	it('flattens helpful messages into comment contents, dropping empty ones', () => {
		const helpful = [
			fakeStatement({ statement: 'Add benches', description: '' }),
			fakeStatement({ statement: '', description: '' }),
			fakeStatement({ statement: 'More shade', description: 'Trees | Awnings' }),
		];
		const payload = buildImprovePayload(option, null, question, helpful);
		expect(payload.comments).toEqual([
			{ content: 'Add benches' },
			{ content: 'More shade\nTrees\nAwnings' },
		]);
	});

	it('handles a missing question without parent context', () => {
		const payload = buildImprovePayload(option, null, null, []);
		expect(payload.parentTitle).toBeUndefined();
		expect(payload.parentDescription).toBeUndefined();
	});
});

describe('composeDraftText', () => {
	it('produces first-line-title text matching the updateSuggestion contract', () => {
		const text = composeDraftText('New title', 'Body one\nBody two');
		expect(text).toBe('New title\nBody one\nBody two');
		// Round-trip: the first line is the title, the rest become paragraphs.
		const [title, ...paras] = text.split('\n');
		expect(title).toBe('New title');
		expect(paras).toEqual(['Body one', 'Body two']);
	});

	it('handles a title-only draft', () => {
		expect(composeDraftText('Just a title', undefined)).toBe('Just a title');
		expect(composeDraftText('Just a title', '')).toBe('Just a title');
	});

	it('trims whitespace and drops blank lines', () => {
		expect(composeDraftText('  Title  ', ' Body \n\n  ')).toBe('Title\nBody');
	});
});

describe('requestPhrasingHelp', () => {
	const signedIn = firebaseAuth.auth.currentUser;
	const request = { title: 'ban cars NOW', description: 'they are loud', parentTitle: 'What now?' };

	afterEach(() => {
		firebaseAuth.auth.currentUser = signedIn;
		logErrorMock.mockClear();
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	/** A fetch that never answers, and rejects when its signal aborts. */
	function hangingFetch() {
		return vi.fn(
			(_url: string, init: RequestInit) =>
				new Promise<never>((_, reject) => {
					init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
				}),
		);
	}

	it("posts the wording with mode 'phrasing' and the ID token", async () => {
		const fetchMock = vi.fn(async () => ({
			ok: true,
			status: 200,
			json: async () => ({
				improvedTitle: ' Close the centre to cars ',
				improvedDescription: ' x ',
			}),
		}));
		vi.stubGlobal('fetch', fetchMock);

		const result = await requestPhrasingHelp(request);

		const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toContain('/improveSuggestion');
		expect(init.method).toBe('POST');
		expect((init.headers as Record<string, string>).Authorization).toBe('Bearer id-token');
		expect(JSON.parse(init.body as string)).toEqual({ ...request, mode: 'phrasing' });
		expect(result).toEqual({ status: 'ok', title: 'Close the centre to cars', description: 'x' });
	});

	it('returns an empty description when the server sends none', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => ({
				ok: true,
				status: 200,
				json: async () => ({ improvedTitle: 'Better' }),
			})),
		);

		expect(await requestPhrasingHelp({ title: 'abc' })).toEqual({
			status: 'ok',
			title: 'Better',
			description: '',
		});
	});

	it('is an error, logged with context, on a failed response', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })),
		);

		expect(await requestPhrasingHelp(request)).toEqual({ status: 'error' });
		expect(logErrorMock).toHaveBeenCalledWith(
			expect.any(Error),
			expect.objectContaining({ operation: 'improveSuggestion.requestPhrasingHelp' }),
		);
	});

	it('is an error when the answer carries no wording', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ improvedTitle: '  ' }) })),
		);

		expect(await requestPhrasingHelp(request)).toEqual({ status: 'error' });
	});

	it('is an error when the network fails', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new TypeError('Failed to fetch');
			}),
		);

		expect(await requestPhrasingHelp(request)).toEqual({ status: 'error' });
		expect(logErrorMock).toHaveBeenCalledTimes(1);
	});

	it.each([401, 429])('is unavailable on HTTP %i', async (status) => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => ({ ok: false, status, json: async () => ({}) })),
		);

		expect(await requestPhrasingHelp(request)).toEqual({ status: 'unavailable' });
		expect(logErrorMock).not.toHaveBeenCalled();
	});

	it('is unavailable, without calling the function, when nobody is signed in', async () => {
		firebaseAuth.auth.currentUser = null;
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);

		expect(await requestPhrasingHelp(request)).toEqual({ status: 'unavailable' });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('is unavailable when the browser is offline', async () => {
		vi.stubGlobal('navigator', { onLine: false });
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);

		expect(await requestPhrasingHelp(request)).toEqual({ status: 'unavailable' });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("stops the fetch when the caller's signal aborts, and logs nothing", async () => {
		const fetchMock = hangingFetch();
		vi.stubGlobal('fetch', fetchMock);
		const controller = new AbortController();

		const pending = requestPhrasingHelp(request, controller.signal);
		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
		controller.abort();

		expect(await pending).toEqual({ status: 'error' });
		const [, init] = fetchMock.mock.calls[0];
		expect(init.signal?.aborted).toBe(true);
		expect(logErrorMock).not.toHaveBeenCalled();
	});

	it('gives up after the timeout and logs it as timed out', async () => {
		vi.useFakeTimers();
		const fetchMock = hangingFetch();
		vi.stubGlobal('fetch', fetchMock);

		const pending = requestPhrasingHelp(request);
		await vi.advanceTimersByTimeAsync(PHRASING_REQUEST_TIMEOUT_MS);

		expect(await pending).toEqual({ status: 'error' });
		expect(logErrorMock).toHaveBeenCalledWith(
			expect.any(Error),
			expect.objectContaining({ metadata: expect.objectContaining({ timedOut: true }) }),
		);
	});
});
