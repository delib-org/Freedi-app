import { isPhrasingHelpEnabled } from '../phrasingHelpSetting';

describe('isPhrasingHelpEnabled', () => {
	it('is on when the setting was never written', () => {
		expect(isPhrasingHelpEnabled(undefined)).toBe(true);
		expect(isPhrasingHelpEnabled(null)).toBe(true);
		expect(isPhrasingHelpEnabled({})).toBe(true);
		expect(isPhrasingHelpEnabled({ enableAIImprovement: undefined })).toBe(true);
		expect(isPhrasingHelpEnabled({ enableAIImprovement: null })).toBe(true);
	});

	it('is on when explicitly true', () => {
		expect(isPhrasingHelpEnabled({ enableAIImprovement: true })).toBe(true);
	});

	it('is off only when explicitly false', () => {
		expect(isPhrasingHelpEnabled({ enableAIImprovement: false })).toBe(false);
	});
});
