import { describe, expect, it } from 'vitest';
import { preconnectScript } from '../../../vite-plugin-preconnect';

const ENV = {
	VITE_FIREBASE_PROJECT_ID: 'my-project',
	VITE_FIREBASE_DATABASE_URL: 'https://my-project-default-rtdb.europe-west1.firebasedatabase.app',
};

describe('preconnect hosts', () => {
	it('names the functions host of the project and region the bundle calls', () => {
		expect(preconnectScript(ENV)).toContain('https://me-west1-my-project.cloudfunctions.net');
	});

	it('names the realtime database host, origin only', () => {
		const script = preconnectScript(ENV) ?? '';

		expect(script).toContain('"https://my-project-default-rtdb.europe-west1.firebasedatabase.app"');
		expect(script).not.toContain('firebasedatabase.app/');
	});

	it('adds the App Check and reCAPTCHA hosts only for the production hosts', () => {
		const script = preconnectScript(ENV) ?? '';

		expect(script).toContain('content-firebaseappcheck.googleapis.com');
		expect(script).toContain('www.gstatic.com');
		expect(script).toMatch(/\["join-class\.wizcol\.com".*\]\.indexOf\(h\)>-1\)o=o\.concat/);
	});

	it('does nothing on localhost', () => {
		expect(preconnectScript(ENV)).toContain('h==="localhost"');
	});

	it('keeps the list short', () => {
		const script = preconnectScript(ENV) ?? '';
		const origins = script.match(/https:\/\/[a-z0-9.-]+/g) ?? [];

		expect(new Set(origins).size).toBeLessThanOrEqual(5);
	});

	it('emits nothing when the build has no project to name', () => {
		expect(preconnectScript({})).toBeNull();
	});
});
