import { ResultsBy } from '@freedi/shared-types';
import { formatRangeValue, getRangeConfig, toDisplayValue } from '../resultsRangeConfig';

describe('resultsRangeConfig', () => {
	it('reads agreement as a whole number from -100 to 100, with no percent sign', () => {
		const config = getRangeConfig(ResultsBy.consensus);

		expect([config.min, config.max]).toEqual([-100, 100]);
		expect(formatRangeValue(config, 55)).toBe('55');
	});

	it('converts agreement between the slider and the stored fraction', () => {
		const config = getRangeConfig(ResultsBy.consensus);

		expect(config.convert(55)).toBe(0.55);
		expect(toDisplayValue(config, ResultsBy.consensus, 0.4)).toBe(40);
	});

	it('treats a legacy percentage stored for agreement as unset', () => {
		const config = getRangeConfig(ResultsBy.consensus);

		expect(toDisplayValue(config, ResultsBy.consensus, 40)).toBe(0);
	});

	it('passes counts through unchanged', () => {
		const config = getRangeConfig(ResultsBy.mostLiked);

		expect(config.convert(12)).toBe(12);
		expect(formatRangeValue(config, 12)).toBe('12');
	});
});
