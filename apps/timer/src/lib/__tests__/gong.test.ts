import { PARTIALS, perceivedGain } from '../gong';

describe('gong', () => {
	it('is silent at zero and loudest at full volume', () => {
		expect(perceivedGain(0)).toBe(0);
		expect(perceivedGain(1)).toBeGreaterThan(perceivedGain(0.5));
		expect(perceivedGain(2)).toBe(perceivedGain(1));
		expect(perceivedGain(-1)).toBe(0);
	});

	it('lets the higher partials die first, so the tail stays warm', () => {
		for (let i = 1; i < PARTIALS.length; i++) {
			expect(PARTIALS[i].ratio).toBeGreaterThan(PARTIALS[i - 1].ratio);
			expect(PARTIALS[i].decaySeconds).toBeLessThan(PARTIALS[i - 1].decaySeconds);
		}
	});
});
