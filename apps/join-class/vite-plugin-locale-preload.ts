import type { HtmlTagDescriptor, IndexHtmlTransformResult, Plugin } from 'vite';
import type { OutputBundle, OutputChunk } from 'rollup';
import { BOOT_WORDS } from './src/lib/locales/bootWords';

/**
 * Emits an inline boot script that preloads the visitor's locale chunk.
 *
 * Splitting translations per language (see `src/lib/i18n.ts`) removes ~37 kB
 * gzipped from the entry chunk, but naively it trades those bytes for a round
 * trip: the browser can't know a locale chunk exists until the entry chunk has
 * downloaded, parsed, and reached its `import()`. On the slow connections this
 * whole effort targets, that round trip can cost more than the bytes saved.
 *
 * So we resolve the hashed locale filenames at build time, hand them to a tiny
 * script in `<head>`, and let it inject a `<link rel="modulepreload">` for the
 * one language this visitor will actually use. The request then starts during
 * HTML parse — alongside the entry bundle, not behind it — and the later
 * `import()` is served from the preload cache.
 *
 * The same script sets `dir`/`lang` on `<html>` immediately, so the boot splash
 * renders right-to-left from the first frame instead of flipping, and preloads
 * Assistant for every visitor but a student on a lesson link, whose screens draw in Fredoka:
 * 29 kB in front of the bundle for a font nobody saw (0.4 s on slow 3G). A lesson with the solid
 * look fetches it when its text first uses it. The Hebrew subset is preloaded in every language. Unicode-range makes the browser fetch
 * that subset only once Hebrew text is laid out — which for non-Hebrew UI
 * languages still happens (Hebrew questions/options are user content), and then
 * it was the last request on the page (6.2s on slow 4G, after a fallback-font
 * flash). The file is 7.5 kB, so preloading it everywhere is cheaper than the
 * late swap.
 *
 * Language detection here MUST mirror `detectLanguage()` in `src/lib/i18n.ts`.
 * A mismatch only wastes a preload — it can't render the wrong language, since
 * i18n.ts remains the sole authority on what actually gets applied.
 */

/** Locales with their own chunk (English too: it is a lazily loaded fallback). */
const LOCALES = ['ar', 'de', 'en', 'es', 'fa', 'he', 'nl'];
const RTL = ['ar', 'fa', 'he'];

function findLocaleChunks(bundle: OutputBundle): Record<string, string> {
	const map: Record<string, string> = {};

	for (const file of Object.values(bundle)) {
		if (file.type !== 'chunk') continue;
		const chunk = file as OutputChunk;
		const id = chunk.facadeModuleId;
		if (!id) continue;

		const match = /[\\/]src[\\/]lib[\\/]locales[\\/]([a-z]{2})\.ts$/.exec(id);
		if (match && LOCALES.includes(match[1])) {
			map[match[1]] = `/${chunk.fileName}`;
		}
	}

	return map;
}

function bootScript(chunks: Record<string, string>): string {
	// Kept deliberately small and dependency-free — it runs before anything
	// else and blocks HTML parsing for the length of its execution.
	return `(function(){try{
var C=${JSON.stringify(chunks)};
var R=${JSON.stringify(RTL)};
var l=null;
try{l=new URLSearchParams(location.search).get('lang')}catch(e){}
if(!C[l]&&l!=='en'){try{l=localStorage.getItem('freedi_joinclass_lang')}catch(e){l=null}}
if(!C[l]&&l!=='en'){l='he'}
var d=document.documentElement;
d.lang=l;
d.dir=R.indexOf(l)>-1?'rtl':'ltr';
function p(href,as,type){var k=document.createElement('link');k.rel=as==='font'?'preload':'modulepreload';k.href=href;if(as){k.as=as}if(type){k.type=type}k.crossOrigin='anonymous';document.head.appendChild(k)}
if(C[l]){p(C[l])}
if(!/^\\/(m|c|seat)\\//.test(location.pathname)){p('/fonts/assistant-latin.woff2','font','font/woff2');p('/fonts/assistant-hebrew.woff2','font','font/woff2')}
}catch(e){}})();`;
}

/**
 * The first words of the splash, in the visitor's language, written as soon as the splash is parsed
 * (the head script above has already set `<html lang>`): the stage word "connecting" and the
 * tagline. The app takes over these same elements later (src/views/Splash.ts), so the words
 * never change under the student's eyes.
 */
export function bootWordsScript(): string {
	return `(function(){try{var W=${JSON.stringify(BOOT_WORDS)};var w=W[document.documentElement.lang];if(!w)return;document.getElementById("boot-text").textContent=w.connecting;document.querySelector(".boot-splash__tagline").textContent=w.tagline}catch(e){}})();`;
}

const APP_ROOT = '<div id="app"';

/**
 * Moves the entry stylesheet from `<head>` to just after the splash, and puts the splash's words
 * before it. In the head it held back the first paint until it had downloaded (3 s on slow 3G),
 * though the splash carries its own inline styles. After the splash, the browser paints the splash
 * at once and still runs the app only when the stylesheet is in, so no unstyled screen shows.
 */
export function paintSplashFirst(html: string): string {
	const sheets = html.match(/[ \t]*<link rel="stylesheet"[^>]*>\n?/g) ?? [];
	if (!html.includes(APP_ROOT)) throw new Error('index.html has no #app to put the styles before');
	const words = `<script>${bootWordsScript()}</script>\n`;
	const rest = sheets.reduce((page, sheet) => page.replace(sheet, ''), html);

	return rest.replace(APP_ROOT, () => `${words}${sheets.join('')}${APP_ROOT}`);
}

export function localePreload(): Plugin {
	return {
		name: 'join-locale-preload',
		// `post` so the bundle is complete and chunk hashes are final.
		enforce: 'post',
		apply: 'build',

		transformIndexHtml: {
			order: 'post',
			handler(source, ctx): IndexHtmlTransformResult {
				if (!ctx.bundle) return [];
				const html = paintSplashFirst(source);

				const chunks = findLocaleChunks(ctx.bundle);
				if (Object.keys(chunks).length === 0) {
					console.warn(
						'No locale chunks found in the bundle — locale preloading is inactive. ' +
							'Did the dynamic imports in src/lib/i18n.ts change shape?',
					);

					return html;
				}

				const tags: HtmlTagDescriptor[] = [
					{
						tag: 'script',
						attrs: { type: 'text/javascript' },
						children: bootScript(chunks),
						injectTo: 'head',
					},
				];

				return { html, tags };
			},
		},
	};
}
