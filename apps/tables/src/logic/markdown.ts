import DOMPurify from 'dompurify';
import { Marked } from 'marked';

/**
 * The host's explanation page is markdown that other people's browsers render, so
 * nothing the host types is ever trusted: the markdown becomes HTML, and that HTML
 * passes a strict allow-list before it reaches the page. Same sanitiser (DOMPurify)
 * that Mass Consensus and Sign use.
 */

const ALLOWED_TAGS: readonly string[] = [
	'p',
	'br',
	'hr',
	'strong',
	'em',
	'del',
	'code',
	'pre',
	'blockquote',
	'ul',
	'ol',
	'li',
	'h1',
	'h2',
	'h3',
	'h4',
	'a',
	'img',
];

const ALLOWED_ATTRIBUTES: readonly string[] = [
	'href',
	'src',
	'alt',
	'title',
	'target',
	'rel',
	'loading',
];

/** A picture must come over https: no data:, blob: or relative address. */
const SECURE_URL = /^https:\/\//i;
/** A link may open a web page or a mail program, nothing else. */
const SAFE_LINK = /^(https?:|mailto:)/i;

const parser = new Marked({ gfm: true, breaks: true });

/** The link and picture rules, kept as a hook so every sanitise call goes through them. */
function guardAttributes(node: Element): void {
	if (node.tagName === 'IMG') {
		const src = node.getAttribute('src') ?? '';

		if (!SECURE_URL.test(src)) node.remove();
		else node.setAttribute('loading', 'lazy');
	}
	if (node.tagName === 'A') {
		const href = node.getAttribute('href') ?? '';

		if (!SAFE_LINK.test(href)) node.removeAttribute('href');
		node.setAttribute('target', '_blank');
		node.setAttribute('rel', 'noopener noreferrer');
	}
}

let hooked = false;

function purifier(): typeof DOMPurify {
	if (!hooked) {
		DOMPurify.addHook('afterSanitizeAttributes', guardAttributes);
		hooked = true;
	}

	return DOMPurify;
}

/**
 * Markdown to HTML that is safe to insert into the page: scripts, styles, forms, frames, event
 * handlers and javascript: or data: addresses are gone; only text formatting, lists, links
 * (opened in a new tab) and https pictures remain.
 */
export function renderMarkdown(source: string): string {
	const html = parser.parse(source, { async: false });

	return purifier().sanitize(html, {
		ALLOWED_TAGS: [...ALLOWED_TAGS],
		ALLOWED_ATTR: [...ALLOWED_ATTRIBUTES],
		ALLOW_DATA_ATTR: false,
	});
}
