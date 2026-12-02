import { act, renderHook, waitFor } from '@testing-library/react';
import { Statement, StatementType } from '@freedi/shared-types';
import type { PhrasingHelpResult } from '@/services/suggestionImprovement';
import { usePhrasingHelp } from '../usePhrasingHelp';

const request = jest.fn();

jest.mock('@/services/suggestionImprovement', () => ({
	requestPhrasingHelp: (...args: unknown[]) => request(...args),
}));

const question = {
	statementId: 'q1',
	statement: 'How do we calm traffic?',
	statementType: StatementType.question,
} as unknown as Statement;

interface Props {
	title: string;
	isOffered: boolean;
}

function setup(initial: Partial<Props> = {}) {
	return renderHook(
		({ title, isOffered }: Props) =>
			usePhrasingHelp({ parent: question, draft: { title, description: '' }, isOffered }),
		{ initialProps: { title: 'close main st to cars', isOffered: true, ...initial } },
	);
}

/** A request the test resolves by hand. */
function pending() {
	let resolve: (result: PhrasingHelpResult) => void = () => undefined;
	request.mockReturnValue(new Promise<PhrasingHelpResult>((r) => (resolve = r)));

	return (result: PhrasingHelpResult) => act(async () => resolve(result));
}

describe('usePhrasingHelp', () => {
	beforeEach(() => jest.clearAllMocks());

	it('makes no request until the participant asks', () => {
		const { result } = setup();

		expect(result.current.status).toBe('idle');
		expect(result.current.canAsk).toBe(true);
		expect(request).not.toHaveBeenCalled();
	});

	it('asks with the draft and the question, then shows the proposal beside the original', async () => {
		const resolve = pending();
		const { result } = setup();

		act(() => result.current.ask());
		expect(result.current.status).toBe('loading');
		expect(request.mock.calls[0][0]).toEqual({
			title: 'close main st to cars',
			description: undefined,
			parentTitle: 'How do we calm traffic?',
		});

		await resolve({ status: 'ok', title: 'Close Main Street to cars', description: '' });

		expect(result.current.status).toBe('proposal');
		expect(result.current.original?.title).toBe('close main st to cars');
		expect(result.current.proposal?.title).toBe('Close Main Street to cars');
	});

	it('is inactive under the minimum length and makes no request', () => {
		const { result } = setup({ title: 'ab' });

		act(() => result.current.ask());

		expect(result.current.canAsk).toBe(false);
		expect(request).not.toHaveBeenCalled();
	});

	it('is hidden and silent when it is not offered', () => {
		const { result } = setup({ isOffered: false });

		act(() => result.current.ask());

		expect(result.current.isVisible).toBe(false);
		expect(request).not.toHaveBeenCalled();
	});

	it('cancel aborts the request and drops a late answer', async () => {
		const resolve = pending();
		const { result } = setup();

		act(() => result.current.ask());
		act(() => result.current.cancel());
		expect((request.mock.calls[0][1] as AbortSignal).aborted).toBe(true);
		await resolve({ status: 'ok', title: 'Late', description: '' });

		expect(result.current.status).toBe('idle');
		expect(result.current.proposal).toBeNull();
	});

	it('a request already sent still shows its proposal after the host turns the setting off', async () => {
		const resolve = pending();
		const { result, rerender } = setup();

		act(() => result.current.ask());
		rerender({ title: 'close main st to cars', isOffered: false });
		await resolve({ status: 'ok', title: 'Clearer', description: '' });

		expect(result.current.status).toBe('proposal');
		expect(result.current.isVisible).toBe(true);

		act(() => result.current.closeProposal());
		expect(result.current.isVisible).toBe(false);
		expect(result.current.canAsk).toBe(false);
	});

	it('"already clear" goes away when the text is edited', async () => {
		request.mockResolvedValue({ status: 'ok', title: 'Close main st to cars.', description: '' });
		const { result, rerender } = setup();

		act(() => result.current.ask());
		await waitFor(() => expect(result.current.status).toBe('same'));
		rerender({ title: 'close main st to cars on fridays', isOffered: true });

		expect(result.current.status).toBe('idle');
	});

	it('a second failure in a row ends as unavailable, with nothing more to ask', async () => {
		request.mockResolvedValue({ status: 'error' });
		const { result } = setup();

		act(() => result.current.ask());
		await waitFor(() => expect(result.current.status).toBe('error'));
		act(() => result.current.ask());
		await waitFor(() => expect(result.current.status).toBe('unavailable'));

		expect(result.current.canAsk).toBe(false);
	});

	it('aborts the request when the sheet closes', () => {
		pending();
		const { result, unmount } = setup();

		act(() => result.current.ask());
		unmount();

		expect((request.mock.calls[0][1] as AbortSignal).aborted).toBe(true);
	});
});
