import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEEDS_PART } from '@freedi/shared-types';
import type { ClassComparison, ClassNeedsGame } from '@freedi/shared-types';
import { compareGameAt, comparePlan } from './gameFixture';

const { updateDoc, captureException, needsStore } = vi.hoisted(() => ({
	updateDoc: vi.fn(),
	captureException: vi.fn(),
	needsStore: { game: null as unknown },
}));

vi.mock('../../firebase', () => ({ db: {}, doc: vi.fn(), updateDoc, deleteField: vi.fn() }));
vi.mock('../../sentry', () => ({ captureException }));
vi.mock('../../i18n', () => ({ t: (key: string) => key }));
vi.mock('../../classroom/seatMoved', () => ({ isSeatMoved: () => false }));
vi.mock('../gameListeners', () => ({ needsStore }));

import { savePlacements } from '../comparison';

const LATER_MS = 10_000;
const refused = Object.assign(new Error('Missing or insufficient permissions.'), {
	code: 'permission-denied',
});
const SET = { mainId: 'main1', uid: 'me', rows: ['n1'], dealt: [] } as unknown as ClassComparison;

/** The game while the class places, and the part right after it. */
function placing(shift = 0): ClassNeedsGame {
	const plan = comparePlan();
	const stepIndex = plan.steps.findIndex((step) =>
		step.parts.some((part) => part.key === NEEDS_PART.place),
	);
	const partIndex = plan.steps[stepIndex].parts.findIndex((part) => part.key === NEEDS_PART.place);

	return compareGameAt(stepIndex + shift, shift ? 0 : partIndex, { seq: 1 + shift });
}

describe('a refused choice in the comparison (FREEDI-APP-3S, 4C)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.clearAllMocks();
		updateDoc.mockRejectedValue(refused);
		needsStore.game = placing();
	});
	afterEach(() => vi.useRealTimers());

	it.each([
		['the class moved on', () => (needsStore.game = placing(1))],
		['the student left the game', () => (needsStore.game = null)],
		['another game is on screen', () => (needsStore.game = { ...placing(), mainId: 'main2' })],
		['the game was paused', () => (needsStore.game = { ...placing(), status: 'paused' })],
	])('is not reported when %s, and still fails for the caller', async (_why, change) => {
		await expect(savePlacements(SET, {})).rejects.toBe(refused);
		change();
		vi.advanceTimersByTime(LATER_MS);

		expect(captureException).not.toHaveBeenCalled();
	});

	it('is reported when the class still compares: the rules refuse what they should take', async () => {
		await expect(savePlacements(SET, {})).rejects.toBe(refused);
		vi.advanceTimersByTime(LATER_MS);

		expect(captureException).toHaveBeenCalledWith(refused, {
			operation: 'needs.savePlacements',
			mainId: 'main1',
		});
	});

	it('any other failure is reported at once', async () => {
		updateDoc.mockRejectedValue(new Error('broken'));
		await expect(savePlacements(SET, {})).rejects.toThrow();

		expect(captureException).toHaveBeenCalledTimes(1);
	});
});
