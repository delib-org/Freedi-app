import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/improveSuggestion', () => ({ requestPhrasingHelp: vi.fn() }));

import { createPhrasingController } from '../phrasingController';
import type { PhrasingHelpResult } from '../phrasingState';

interface Pending {
	resolve: (result: PhrasingHelpResult) => void;
	signal: AbortSignal | undefined;
	body: { title: string; description?: string; parentTitle?: string };
}

function setup() {
	const pending: Pending[] = [];
	const request = vi.fn(
		(body: Pending['body'], signal?: AbortSignal) =>
			new Promise<PhrasingHelpResult>((resolve) => pending.push({ resolve, signal, body })),
	);
	const onChange = vi.fn();
	const controller = createPhrasingController(onChange, request);

	return { controller, request, onChange, pending };
}

const flush = (): Promise<void> => Promise.resolve();
const ok: PhrasingHelpResult = { status: 'ok', title: 'Close the centre to cars', description: '' };

describe('createPhrasingController', () => {
	it('sends the title, the body and the question, then shows the proposal', async () => {
		const { controller, pending, onChange } = setup();

		controller.ask('ban cars now!!\nthey are loud', 'What should the city do?');
		expect(controller.getState().status).toBe('loading');
		expect(pending[0].body).toEqual({
			title: 'ban cars now!!',
			description: 'they are loud',
			parentTitle: 'What should the city do?',
		});

		pending[0].resolve(ok);
		await flush();
		expect(controller.getState().status).toBe('proposal');
		expect(onChange).toHaveBeenCalledTimes(2);
	});

	it('omits an empty description', () => {
		const { controller, pending } = setup();
		controller.ask('ban cars now');
		expect(pending[0].body.description).toBeUndefined();
	});

	it('does not ask for text that is too short', () => {
		const { controller, request } = setup();
		expect(controller.canAsk('ab')).toBe(false);
		controller.ask('ab');
		expect(request).not.toHaveBeenCalled();
	});

	it('cancel aborts the request and drops its late result', async () => {
		const { controller, pending } = setup();
		controller.ask('ban cars now');
		controller.cancel();
		expect(pending[0].signal?.aborted).toBe(true);
		expect(controller.getState().status).toBe('idle');

		pending[0].resolve(ok);
		await flush();
		expect(controller.getState().status).toBe('idle');
	});

	it('typing while waiting aborts and returns to idle', async () => {
		const { controller, pending } = setup();
		controller.ask('ban cars now');
		controller.textEdited();
		expect(pending[0].signal?.aborted).toBe(true);

		pending[0].resolve(ok);
		await flush();
		expect(controller.getState().status).toBe('idle');
	});

	it('typing after a proposal clears it', async () => {
		const { controller, pending } = setup();
		controller.ask('ban cars now');
		pending[0].resolve(ok);
		await flush();
		controller.textEdited();
		expect(controller.getState().proposal).toBeNull();
		expect(controller.canAsk('ban cars now please')).toBe(true);
	});

	it('closeProposal returns to idle', async () => {
		const { controller, pending } = setup();
		controller.ask('ban cars now');
		pending[0].resolve(ok);
		await flush();
		controller.closeProposal();
		expect(controller.getState().status).toBe('idle');
	});

	it('dispose aborts and stops notifying', async () => {
		const { controller, pending, onChange, request } = setup();
		controller.ask('ban cars now');
		onChange.mockClear();
		controller.dispose();
		expect(pending[0].signal?.aborted).toBe(true);

		pending[0].resolve(ok);
		await flush();
		controller.ask('ban cars now');
		expect(onChange).not.toHaveBeenCalled();
		expect(request).toHaveBeenCalledTimes(1);
	});
});
