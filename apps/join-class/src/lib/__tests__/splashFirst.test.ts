import { describe, expect, it } from 'vitest';
import { paintSplashFirst } from '../../../vite-plugin-locale-preload';

const SHEET = '<link rel="stylesheet" crossorigin href="/assets/index-abc.css">';
const PAGE = `<head>
    ${SHEET}
  </head>
  <body>
    <div class="boot-splash" id="boot-splash"><span id="boot-text"></span></div>
    <div id="app" role="main"></div>
  </body>`;

describe('paintSplashFirst', () => {
	const html = paintSplashFirst(PAGE);

	it('keeps the stylesheet once, after the splash and before the app', () => {
		expect(html.split(SHEET)).toHaveLength(2);
		expect(html.indexOf('id="boot-splash"')).toBeLessThan(html.indexOf(SHEET));
		expect(html.indexOf(SHEET)).toBeLessThan(html.indexOf('<div id="app"'));
	});

	it('writes the words of the splash before the stylesheet, which would hold the script back', () => {
		expect(html.indexOf('getElementById("boot-text")')).toBeGreaterThan(
			html.indexOf('id="boot-text"'),
		);
		expect(html.indexOf('getElementById("boot-text")')).toBeLessThan(html.indexOf(SHEET));
	});

	it('fails the build when the page has no app root', () => {
		expect(() => paintSplashFirst('<body></body>')).toThrow();
	});
});
