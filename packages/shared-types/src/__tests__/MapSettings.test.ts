// setupTests mocks valibot for every suite; this one checks real parsing.
jest.unmock('valibot');

import { safeParse } from 'valibot';
import { MapSettingsSchema } from '../models/statement/StatementSettings';

describe('MapSettingsSchema', () => {
	it('accepts a top-answers limit beside the stored filterMetric', () => {
		const result = safeParse(MapSettingsSchema, { filterMetric: 'none', topAnswersLimit: 6 });

		expect(result.success).toBe(true);
	});

	it('keeps settings saved before the field existed valid', () => {
		const result = safeParse(MapSettingsSchema, { filterMetric: 'consensus', minConsensus: 0.2 });

		expect(result.success).toBe(true);
	});

	it('still refuses an unknown filterMetric, which is why top answers is not one', () => {
		const result = safeParse(MapSettingsSchema, { filterMetric: 'top' });

		expect(result.success).toBe(false);
	});
});
