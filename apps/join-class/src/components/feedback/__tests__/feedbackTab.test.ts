// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const placement = vi.hoisted(() => ({ clearTopFor: vi.fn() }));
vi.mock('../tabPlacement', () => placement);

import { placeSoon } from '../FeedbackTab';

describe('placing the feedback tab', () => {
	let tab: HTMLElement;

	beforeEach(() => {
		vi.useFakeTimers();
		placement.clearTopFor.mockReset().mockReturnValue(240);
		tab = document.body.appendChild(document.createElement('button'));
	});
	afterEach(() => {
		vi.runOnlyPendingTimers();
		vi.useRealTimers();
		tab.remove();
	});

	it('moves off the text also on a screen that redraws all the time', () => {
		for (let i = 0; i < 10; i++) {
			placeSoon(tab);
			vi.advanceTimersByTime(100);
		}
		expect(tab.style.top).toBe('240px');
	});

	it('looks for a place once for many redraws, and again after the next one', () => {
		placeSoon(tab);
		placeSoon(tab);
		vi.advanceTimersByTime(1000);
		expect(placement.clearTopFor).toHaveBeenCalledTimes(1);
		placement.clearTopFor.mockReturnValue(null);
		placeSoon(tab);
		vi.advanceTimersByTime(1000);
		expect(tab.classList.contains('feedback-tab--placed')).toBe(false);
	});
});
