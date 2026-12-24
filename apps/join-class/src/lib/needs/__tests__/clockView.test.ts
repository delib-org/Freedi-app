import { describe, expect, it } from 'vitest';
import { addMinute, idleClock, overClock, startClock, stopClock } from '@freedi/shared-types';
import { clockView } from '../clockView';

const T0 = 1_800_000_000_000;
const clock = startClock(90_000, T0);

describe('clockView', () => {
	it('counts down on server time, rounding up', () => {
		expect(clockView(clock, T0)).toEqual({ mode: 'left', seconds: 90, digits: '1:30', share: 1 });
		expect(clockView(clock, T0 + 25_500)).toMatchObject({ seconds: 65, digits: '1:05' });
	});

	it('says "finishing" in the last ten seconds and "over" at zero', () => {
		expect(clockView(clock, T0 + 79_999).mode).toBe('left');
		expect(clockView(clock, T0 + 80_000).mode).toBe('ending');
		expect(clockView(clock, T0 + 89_999)).toMatchObject({ mode: 'ending', digits: '0:01' });
		expect(clockView(clock, T0 + 95_000)).toMatchObject({ mode: 'over', digits: '0:00', share: 0 });
	});

	it('stands while the teacher stopped it, also in the last seconds', () => {
		const stopped = stopClock(clock, T0 + 85_000);
		expect(clockView(stopped, T0 + 500_000)).toMatchObject({ mode: 'stopped', digits: '0:05' });
	});

	it('an added minute counts in the total, so the bar never passes full', () => {
		expect(clockView(addMinute(clock), T0)).toMatchObject({ digits: '2:30', share: 1 });
	});

	it('shows no time in an untimed part and "over" when the plan ended', () => {
		expect(clockView(idleClock(), T0).mode).toBe('none');
		expect(clockView(overClock(clock, T0), T0).mode).toBe('over');
	});
});
