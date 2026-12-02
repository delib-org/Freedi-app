import { AuthenticationError } from '@/utils/errorHandling';
import { PHRASING_HELP } from '@/constants/common';

const getAuthHeaders = jest.fn();
const logError = jest.fn();

jest.mock('@/controllers/db/configKey', () => ({
	__esModule: true,
	default: { projectId: 'demo' },
}));
jest.mock('@/controllers/db/authHeaders', () => ({
	getAuthHeaders: () => getAuthHeaders(),
}));
jest.mock('@/utils/errorHandling', () => ({
	...jest.requireActual('@/utils/errorHandling'),
	logError: (...args: unknown[]) => logError(...args),
}));

import { requestPhrasingHelp } from '../suggestionImprovement';

const fetchMock = jest.fn();
const request = { title: 'close main st to cars', parentTitle: 'How do we calm traffic?' };

function respond(status: number, body: unknown = {}) {
	fetchMock.mockResolvedValue({
		ok: status >= 200 && status < 300,
		status,
		json: async () => body,
	});
}

function setOnline(isOnline: boolean) {
	Object.defineProperty(window.navigator, 'onLine', { value: isOnline, configurable: true });
}

describe('requestPhrasingHelp', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		global.fetch = fetchMock as unknown as typeof fetch;
		getAuthHeaders.mockResolvedValue({ Authorization: 'Bearer token' });
		setOnline(true);
	});

	afterEach(() => jest.useRealTimers());

	it('calls improveSuggestion in phrasing mode and returns the wording', async () => {
		respond(200, { improvedTitle: ' Close Main Street to cars ', improvedDescription: 'x' });

		const result = await requestPhrasingHelp(request);

		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toContain('/improveSuggestion');
		expect(JSON.parse(String(init.body))).toEqual({ ...request, mode: 'phrasing' });
		expect(result).toEqual({ status: 'ok', title: 'Close Main Street to cars', description: 'x' });
	});

	it('is "unavailable" when the rate limit is reached, without logging an error', async () => {
		respond(429);

		expect(await requestPhrasingHelp(request)).toEqual({ status: 'unavailable' });
		expect(logError).not.toHaveBeenCalled();
	});

	it('is "unavailable" offline, and makes no request', async () => {
		setOnline(false);

		expect(await requestPhrasingHelp(request)).toEqual({ status: 'unavailable' });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('is "unavailable" when nobody is signed in', async () => {
		getAuthHeaders.mockRejectedValue(new AuthenticationError('User not authenticated'));

		expect(await requestPhrasingHelp(request)).toEqual({ status: 'unavailable' });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('is an "error" on a server failure, logged with context', async () => {
		respond(500);

		expect(await requestPhrasingHelp(request)).toEqual({ status: 'error' });
		expect(logError).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ operation: 'services.suggestionImprovement.requestPhrasingHelp' }),
		);
	});

	it('is an "error" when the answer carries no wording, or the network fails', async () => {
		respond(200, { improvedTitle: '  ' });
		expect(await requestPhrasingHelp(request)).toEqual({ status: 'error' });

		fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
		expect(await requestPhrasingHelp(request)).toEqual({ status: 'error' });
	});

	it('gives up after the phone-sized timeout', async () => {
		jest.useFakeTimers();
		fetchMock.mockImplementation(
			(_url: string, init: RequestInit) =>
				new Promise((_resolve, reject) => {
					init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
				}),
		);

		const waiting = requestPhrasingHelp(request);
		await jest.advanceTimersByTimeAsync(PHRASING_HELP.REQUEST_TIMEOUT_MS);

		expect(PHRASING_HELP.REQUEST_TIMEOUT_MS).toBeLessThan(45000);
		expect(await waiting).toEqual({ status: 'error' });
		expect(logError).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ metadata: expect.objectContaining({ timedOut: true }) }),
		);
	});

	it('stops quietly when the caller cancels', async () => {
		fetchMock.mockImplementation(
			(_url: string, init: RequestInit) =>
				new Promise((_resolve, reject) => {
					init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
				}),
		);
		const controller = new AbortController();

		const waiting = requestPhrasingHelp(request, controller.signal);
		await Promise.resolve();
		await Promise.resolve();
		controller.abort();

		expect(await waiting).toEqual({ status: 'error' });
		expect(logError).not.toHaveBeenCalled();
	});
});
