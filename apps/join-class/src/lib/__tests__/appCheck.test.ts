import { describe, expect, it } from 'vitest';
import { appCheckModeFor } from '../appCheck';

describe('appCheckModeFor', () => {
	it('verifies on the production hosts of Class', () => {
		expect(appCheckModeFor('join-class.wizcol.com')).toBe('production');
		expect(appCheckModeFor('class.wizcol.com')).toBe('production');
		expect(appCheckModeFor('jc-wizcol.web.app')).toBe('production');
	});

	it('stays off on localhost and on any other host', () => {
		expect(appCheckModeFor('localhost')).toBe('off');
		expect(appCheckModeFor('127.0.0.1')).toBe('off');
		expect(appCheckModeFor('jc-wizcol--preview-abc.web.app')).toBe('off');
		expect(appCheckModeFor('evil.example')).toBe('off');
	});
});
