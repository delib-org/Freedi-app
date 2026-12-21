import { describe, expect, it } from 'vitest';
import type { Event } from '@sentry/browser';
import { scrubBreadcrumb, scrubEvent, scrubUrl } from '../sentryScrub';

describe('scrubUrl', () => {
	it.each([
		['/c/123456', '/c/:code'],
		['/m/abcDEF123', '/m/:mid'],
		['/seat/XK39-22', '/seat/:seat'],
		['/t/abc123/plan', '/t/:mid/plan'],
		['/t/abc123/table/4', '/t/:mid/table/4'],
		['https://class.example.com/c/123456', 'https://class.example.com/c/:code'],
		['https://class.example.com/m/abc?x=1#top', 'https://class.example.com/m/:mid?x=1#top'],
		['/?code=123456', '/?code=:code'],
		['/?code=123456&error=unknown', '/?code=:code&error=unknown'],
		[
			'https://class.example.com/?error=offline&code=123456',
			'https://class.example.com/?error=offline&code=:code',
		],
		['/#!/c/123456', '/#!/c/:code'],
		['/m/abc?mid=zzz', '/m/:mid?mid=:mid'],
	])('%s', (input, expected) => {
		expect(scrubUrl(input)).toBe(expected);
	});

	it('leaves other paths, and already scrubbed ones, alone', () => {
		expect(scrubUrl('/login')).toBe('/login');
		expect(scrubUrl('/t')).toBe('/t');
		expect(scrubUrl('/c/:code')).toBe('/c/:code');
		expect(
			scrubUrl(
				'https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel?VER=8',
			),
		).toBe('https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel?VER=8');
	});

	it('hides ids in Firestore document paths', () => {
		expect(
			scrubUrl(
				'https://f.example.com/v1/projects/p/databases/(default)/documents/classCodes/123456',
			),
		).toBe('https://f.example.com/v1/projects/p/databases/(default)/documents/classCodes/:code');
	});
});

describe('scrubBreadcrumb', () => {
	it('navigation from and to', () => {
		const out = scrubBreadcrumb({
			category: 'navigation',
			data: { from: '/c/123456', to: '/m/lesson9' },
		});
		expect(out.data).toEqual({ from: '/c/:code', to: '/m/:mid' });
	});

	it('fetch and xhr urls', () => {
		const out = scrubBreadcrumb({
			category: 'fetch',
			data: { url: 'https://x.test/seat/AB12', status_code: 200 },
		});
		expect(out.data).toEqual({ url: 'https://x.test/seat/:seat', status_code: 200 });
	});

	it('does not change the one it was given', () => {
		const input = { category: 'navigation', data: { to: '/c/123456' } };
		scrubBreadcrumb(input);
		expect(input.data.to).toBe('/c/123456');
	});
});

describe('scrubEvent', () => {
	it('the page url, the query string, the Referer and the breadcrumbs of an error', () => {
		const event: Event = {
			type: undefined,
			request: {
				url: 'https://class.example.com/c/123456',
				query_string: 'code=123456&x=1',
				headers: { Referer: 'https://class.example.com/m/lesson9', 'User-Agent': 'ua' },
			},
			breadcrumbs: [{ category: 'navigation', data: { from: '/', to: '/c/123456' } }],
		};
		const out = scrubEvent(event);

		expect(out.request?.url).toBe('https://class.example.com/c/:code');
		expect(out.request?.query_string).toBe('code=:code&x=1');
		expect(out.request?.headers).toEqual({
			Referer: 'https://class.example.com/m/:mid',
			'User-Agent': 'ua',
		});
		expect(out.breadcrumbs?.[0].data).toEqual({ from: '/', to: '/c/:code' });
		expect(JSON.stringify(out)).not.toMatch(/123456|lesson9/);
	});

	it('a transaction: name, url and span descriptions', () => {
		const event: Event = {
			type: 'transaction',
			transaction: '/m/lesson9',
			request: { url: 'https://class.example.com/m/lesson9' },
			spans: [
				{
					span_id: 'a',
					trace_id: 'b',
					start_timestamp: 1,
					description: 'GET https://class.example.com/seat/AB12',
					data: { 'http.url': 'https://class.example.com/seat/AB12' },
				},
			],
		};
		const out = scrubEvent(event);

		expect(JSON.stringify(out)).not.toMatch(/lesson9|AB12/);
		expect(out.transaction).toBe('/m/:mid');
	});
});

describe('a malformed URL', () => {
	it('does not throw on a stray percent sign, and still hides the code', () => {
		expect(scrubUrl('/?a%=1&code=123456')).toBe('/?a%=1&code=:code');
	});
});
