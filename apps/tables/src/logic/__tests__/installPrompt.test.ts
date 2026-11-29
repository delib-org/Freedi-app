import { describe, expect, it } from 'vitest';
import { decideInstallMode, isIosDevice } from '../installPrompt';
import type { InstallFacts } from '../installPrompt';

const base: InstallFacts = {
	standalone: false,
	promptAvailable: false,
	isIos: false,
	dismissed: false,
	installed: false,
};

describe('decideInstallMode', () => {
	it('offers the button when the browser fired beforeinstallprompt', () => {
		expect(decideInstallMode({ ...base, promptAvailable: true })).toBe('prompt');
	});

	it('shows the Share hint on iPhone / iPad, where no event exists', () => {
		expect(decideInstallMode({ ...base, isIos: true })).toBe('ios-hint');
	});

	it('shows nothing where the browser cannot install', () => {
		expect(decideInstallMode(base)).toBe('none');
	});

	it('shows nothing in an installed app, whatever else is true', () => {
		expect(decideInstallMode({ ...base, standalone: true, promptAvailable: true })).toBe('none');
		expect(decideInstallMode({ ...base, standalone: true, isIos: true })).toBe('none');
	});

	it('hides after appinstalled', () => {
		expect(decideInstallMode({ ...base, installed: true, promptAvailable: true })).toBe('none');
	});

	it('stays hidden once dismissed, button and hint alike', () => {
		expect(decideInstallMode({ ...base, dismissed: true, promptAvailable: true })).toBe('none');
		expect(decideInstallMode({ ...base, dismissed: true, isIos: true })).toBe('none');
	});
});

describe('isIosDevice', () => {
	it('knows an iPhone and an iPad by their user agent', () => {
		expect(
			isIosDevice({
				userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)',
				platform: 'iPhone',
				maxTouchPoints: 5,
			}),
		).toBe(true);
		expect(
			isIosDevice({
				userAgent: 'Mozilla/5.0 (iPad; CPU OS 16_0)',
				platform: 'iPad',
				maxTouchPoints: 5,
			}),
		).toBe(true);
	});

	it('knows an iPad that calls itself a Mac, by its touch screen', () => {
		expect(
			isIosDevice({
				userAgent: 'Mozilla/5.0 (Macintosh)',
				platform: 'MacIntel',
				maxTouchPoints: 5,
			}),
		).toBe(true);
	});

	it('does not take a real Mac or an Android phone for iOS', () => {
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
				platform: 'Linux armv81',
				maxTouchPoints: 5,
			}),
		).toBe(false);
	});
});
