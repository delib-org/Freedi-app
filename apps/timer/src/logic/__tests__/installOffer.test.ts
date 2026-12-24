import { describe, expect, it } from 'vitest';
import { decideInstallOffer, isIosDevice, type InstallFacts } from '../installOffer';

const FRESH: InstallFacts = {
	standalone: false,
	promptAvailable: false,
	isIos: false,
	offered: false,
	installed: false,
};

describe('decideInstallOffer', () => {
	it('offers the browser dialog when the install event arrived', () => {
		expect(decideInstallOffer({ ...FRESH, promptAvailable: true })).toBe('prompt');
	});

	it('offers the Add to Home Screen steps on iPhone', () => {
		expect(decideInstallOffer({ ...FRESH, isIos: true })).toBe('ios-hint');
	});

	it('prefers the real dialog over the steps if both are possible', () => {
		expect(decideInstallOffer({ ...FRESH, isIos: true, promptAvailable: true })).toBe('prompt');
	});

	it('waits when the browser has not offered install yet', () => {
		expect(decideInstallOffer(FRESH)).toBe('none');
	});

	it('never shows again once the sheet was closed on this device', () => {
		expect(decideInstallOffer({ ...FRESH, promptAvailable: true, offered: true })).toBe('none');
		expect(decideInstallOffer({ ...FRESH, isIos: true, offered: true })).toBe('none');
	});

	it('never shows inside the installed app or after installing', () => {
		expect(decideInstallOffer({ ...FRESH, promptAvailable: true, standalone: true })).toBe('none');
		expect(decideInstallOffer({ ...FRESH, isIos: true, installed: true })).toBe('none');
	});
});

describe('isIosDevice', () => {
	it('knows an iPhone by its user agent', () => {
		expect(
			isIosDevice({
				userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)',
				platform: 'iPhone',
				maxTouchPoints: 5,
			}),
		).toBe(true);
	});

	it('knows an iPad that calls itself a Mac by its touch screen', () => {
		expect(
			isIosDevice({
				userAgent: 'Mozilla/5.0 (Macintosh)',
				platform: 'MacIntel',
				maxTouchPoints: 5,
			}),
		).toBe(true);
	});

	it('does not take a real Mac or Android for iOS', () => {
		expect(
			isIosDevice({
				userAgent: 'Mozilla/5.0 (Macintosh)',
				platform: 'MacIntel',
				maxTouchPoints: 0,
			}),
		).toBe(false);
		expect(
			isIosDevice({
				userAgent: 'Mozilla/5.0 (Linux; Android 14)',
				platform: 'Linux armv8l',
				maxTouchPoints: 5,
			}),
		).toBe(false);
	});
});
