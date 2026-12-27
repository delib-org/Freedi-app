import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClassNeedsResponse, ClassNeedsStudentRequest } from '@freedi/shared-types';
import { createRatingSaver } from '../ratingSaver';
import type { RatingSaver } from '../ratingSaver';

const OK: ClassNeedsResponse = { ok: true, seq: 1 };
const refused = (reason: string): ClassNeedsResponse =>
	({ ok: false, reason }) as ClassNeedsResponse;

describe('the saver of faces', () => {
	const call = vi.fn<(req: ClassNeedsStudentRequest) => Promise<ClassNeedsResponse>>();
	const onChange = vi.fn();
	const onError = vi.fn();
	let saver: RatingSaver;
	const settle = async (ms = 0): Promise<void> => {
		await vi.advanceTimersByTimeAsync(ms);
	};

	beforeEach(() => {
		vi.useFakeTimers();
		call.mockReset().mockResolvedValue(OK);
		onChange.mockReset();
		onError.mockReset();
		saver = createRatingSaver({ mainId: 'main1', call, holdMs: 1_500, onChange, onError });
	});
	afterEach(() => {
		saver.close();
		vi.useRealTimers();
	});

	it('shows the face at once and sends it', async () => {
		saver.rate('a', 0.5);
		expect(saver.faces.a).toBe(0.5);
		await settle();
		expect(call).toHaveBeenCalledExactlyOnceWith({
			action: 'rate',
			mainId: 'main1',
			key: 'a',
			value: 0.5,
		});
		expect(onChange).toHaveBeenCalled();
	});

	it('sends one at a time, and only the last face of a card that was tapped twice', async () => {
		let release: (answer: ClassNeedsResponse) => void = () => undefined;
		call.mockReturnValueOnce(new Promise((done) => (release = done)));
		saver.rate('a', 1);
		saver.rate('b', -1);
		saver.rate('b', 0);
		expect(call).toHaveBeenCalledTimes(1);
		release(OK);
		await settle();
		expect(call.mock.calls.map(([req]) => req)).toEqual([
			expect.objectContaining({ key: 'a', value: 1 }),
			expect.objectContaining({ key: 'b', value: 0 }),
		]);
	});

	it('keeps the face lit and tries again while the network is gone', async () => {
		call.mockRejectedValueOnce(new Error('offline'));
		saver.rate('a', 1);
		await settle();
		expect(saver.retrying).toBe(true);
		expect(saver.faces.a).toBe(1);
		expect(onError).toHaveBeenCalledTimes(1);
		await settle(3_000);
		expect(call).toHaveBeenCalledTimes(2);
		expect(saver.retrying).toBe(false);
	});

	it('takes back a face the server refused as too soon, and rests the card', async () => {
		call.mockResolvedValueOnce(refused('too-soon'));
		saver.rate('a', 1);
		await settle();
		expect(saver.faces.a).toBeUndefined();
		expect(saver.held.a).toBeGreaterThan(Date.now());
	});

	it('takes back a face of a proposal that left the hand, without resting the card', async () => {
		call.mockResolvedValueOnce(refused('not-in-hand'));
		saver.rate('a', 1);
		await settle();
		expect(saver.faces.a).toBeUndefined();
		expect(saver.held.a).toBeUndefined();
	});

	it('marks a missing need, and takes a refused mark back', async () => {
		saver.mark('a', 'n2');
		expect(saver.missing.a).toBe('n2');
		await settle();
		expect(call).toHaveBeenCalledWith({
			action: 'markMissing',
			mainId: 'main1',
			key: 'a',
			needId: 'n2',
		});
		call.mockResolvedValueOnce(refused('not-now'));
		saver.mark('b', 'none');
		await settle();
		expect(saver.missing.b).toBeUndefined();
	});

	it('sends nothing after the screen is left', async () => {
		call.mockRejectedValueOnce(new Error('offline'));
		saver.rate('a', 1);
		await settle();
		saver.close();
		await settle(10_000);
		expect(call).toHaveBeenCalledTimes(1);
	});
});
