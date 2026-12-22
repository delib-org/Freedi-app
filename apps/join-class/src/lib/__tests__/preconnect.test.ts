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

	/** The hosts the script opens a connection to, on a page of the live site. */
	const opened = (pathname: string): string[] => {
		const hrefs: string[] = [];
		const page = {
			createElement: () => ({}),
			head: { appendChild: ({ href }: { href: string }) => hrefs.push(href) },
		};
		new Function('location', 'document', preconnectScript(ENV) ?? '')(
			{ hostname: 'join-class.wizcol.com', pathname },
			page,
		);

		return hrefs;
	};

	it('opens nothing a lesson link does not wait for', () => {
		expect(opened('/m/abc')).toEqual([]);
	});

	it('opens only the functions host for a code or a seat', () => {
		const functions = ['https://me-west1-my-project.cloudfunctions.net'];

		expect(opened('/c/123456')).toEqual(functions);
		expect(opened('/seat/abc')).toEqual(functions);
	});

	it('opens them all for a teacher and at the front door', () => {
		expect(opened('/t/abc')).toHaveLength(5);
		expect(opened('/')).toHaveLength(5);
	});
});
