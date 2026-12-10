// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '@/logic/markdown';

describe('renderMarkdown', () => {
	it('renders bold, lists, links and pictures', () => {
		const html = renderMarkdown(
			'**bold**\n\n- one\n- two\n\n[site](https://example.com)\n\n![map](https://example.com/map.png)',
		);

		expect(html).toContain('<strong>bold</strong>');
		expect(html).toContain('<li>one</li>');
		expect(html).toContain('href="https://example.com"');
		expect(html).toContain('src="https://example.com/map.png"');
		expect(html).toContain('alt="map"');
	});

	it('opens links in a new tab without handing over the opener', () => {
		const html = renderMarkdown('[site](https://example.com)');

		expect(html).toContain('target="_blank"');
		expect(html).toContain('rel="noopener noreferrer"');
	});

	it('strips script tags and their contents', () => {
		const html = renderMarkdown('Hello <script>alert(1)</script> world');

		expect(html).not.toContain('<script');
		expect(html).not.toContain('alert(1)');
		expect(html).toContain('Hello');
	});

	it('strips event handlers, frames, styles and forms from raw HTML', () => {
		const html = renderMarkdown(
			'<img src="https://example.com/a.png" onerror="alert(1)"><iframe src="https://evil.example"></iframe><style>*{display:none}</style><form action="https://evil.example"><input></form>',
		);

		expect(html).not.toMatch(/onerror|<iframe|<style|<form|<input/i);
	});

	it('drops javascript: links but keeps the text', () => {
		const html = renderMarkdown('[click](javascript:alert(1))');

		expect(html).not.toContain('javascript:');
		expect(html).toContain('click');
	});

	it('drops pictures that are not https: data:, http: and relative addresses', () => {
		const html = renderMarkdown(
			'![a](data:image/png;base64,AAAA) ![b](http://example.com/b.png) ![c](/c.png)',
		);

		expect(html).not.toContain('<img');
	});
});
