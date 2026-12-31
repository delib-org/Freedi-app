const mockIsLocal = jest.fn();
jest.mock('../isLocalRuntime', () => ({ isLocalRuntime: () => mockIsLocal() }));

import { APP_OPEN_URL, countAppOpen } from '../countAppOpen';

describe('countAppOpen', () => {
	const send = jest.fn();
	const original = globalThis.fetch;
	beforeEach(() => {
		mockIsLocal.mockReturnValue(false);
		send.mockReset().mockResolvedValue({});
		globalThis.fetch = send;
	});
	afterAll(() => {
		globalThis.fetch = original;
	});

	it('sends the name of the app and no credentials', () => {
		countAppOpen('timer');
		expect(send).toHaveBeenCalledWith(
			APP_OPEN_URL,
			expect.objectContaining({
				body: 'timer',
				credentials: 'omit',
				referrerPolicy: 'no-referrer',
			}),
		);
	});

	it('counts nothing on a developer machine', () => {
		mockIsLocal.mockReturnValue(true);
		countAppOpen('qr');
		expect(send).not.toHaveBeenCalled();
	});

	it('never disturbs the app when the network fails', async () => {
		send.mockRejectedValue(new Error('offline'));
		expect(() => countAppOpen('qr')).not.toThrow();
		send.mockImplementation(() => {
			throw new Error('blocked');
		});
		expect(() => countAppOpen('qr')).not.toThrow();
	});
});
