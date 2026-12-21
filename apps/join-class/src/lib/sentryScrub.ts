import type { Breadcrumb, Event } from '@sentry/browser';

/**
 * Keeps what opens a class out of Sentry (all events of the app, not only the entry ones).
 *
 * A class code, a lesson id and a personal seat code are the keys to a lesson. Sentry stores the
 * page URL on every event (`request.url`), the Referer header, navigation breadcrumbs
 * (`from` / `to`), fetch breadcrumbs, transaction names and span descriptions. Each of those
 * goes through `scrubUrl`, which swaps the secret parts of a path or query for a placeholder.
 * Pure functions with no Sentry runtime in them, so the entry chunk stays small.
 */

export const REDACTED_PATHS: readonly (readonly [string, string])[] = [
	['c', ':code'],
	['m', ':mid'],
	['seat', ':seat'],
	['t', ':mid'],
	['classCodes', ':code'],
	['statements', ':id'],
];
/** Query keys whose value is a code or an id (the front door uses `?code=`). */
export const REDACTED_QUERY_KEYS: readonly string[] = ['code', 'mid', 'seat', 'seatCode', 'lesson'];

const PLACEHOLDER_SEGMENT = /^:[a-z]+$/;

function scrubPath(path: string): string {
	const parts = path.split('/');
	for (let i = 0; i < parts.length - 1; i++) {
		const rule = REDACTED_PATHS.find(([name]) => name === parts[i]);
		const next = parts[i + 1];
		if (rule && next !== '' && !PLACEHOLDER_SEGMENT.test(next)) {
			parts[i + 1] = rule[1];
			i++;
		}
	}

	return parts.join('/');
}

/** A stray `%` must not throw here: Sentry would drop the whole event. */
function decodeSafely(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

function scrubQuery(query: string): string {
	return query
		.split('&')
		.map((pair) => {
			const eq = pair.indexOf('=');
			if (eq < 0) return pair;
			const key = decodeSafely(pair.slice(0, eq));

			return REDACTED_QUERY_KEYS.includes(key) ? `${pair.slice(0, eq)}=:${key}` : pair;
		})
		.join('&');
}

/** A URL, a path, a path with a query or a hash: the same with codes and ids replaced. Anything else is returned as is. */
export function scrubUrl(url: string): string {
	const hashAt = url.indexOf('#');
	const noHash = hashAt >= 0 ? url.slice(0, hashAt) : url;
	const hash = hashAt >= 0 ? scrubHash(url.slice(hashAt)) : '';
	const queryAt = noHash.indexOf('?');
	const beforeQuery = queryAt >= 0 ? noHash.slice(0, queryAt) : noHash;
	const query = queryAt >= 0 ? `?${scrubQuery(noHash.slice(queryAt + 1))}` : '';
	const schemeAt = beforeQuery.indexOf('://');
	const pathAt = schemeAt >= 0 ? beforeQuery.indexOf('/', schemeAt + 3) : 0;
	if (pathAt < 0) return `${beforeQuery}${query}${hash}`;
	const origin = beforeQuery.slice(0, pathAt);

	return `${origin}${scrubPath(beforeQuery.slice(pathAt))}${query}${hash}`;
}

function scrubHash(hash: string): string {
	return `#${scrubUrl(hash.slice(1))}`;
}

/** Free text that may hold a URL (a transaction name, a span description such as "GET /c/123456"). */
function scrubText(text: string): string {
	return text.replace(/\S+/g, (word) =>
		word.includes('/') || word.includes('?') ? scrubUrl(word) : word,
	);
}

function scrubData(data: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(data)) {
		out[key] =
			typeof value === 'string' && /url|from|to|href|referrer/i.test(key) ? scrubUrl(value) : value;
	}

	return out;
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
	const next: Breadcrumb = { ...breadcrumb };
	if (breadcrumb.data) next.data = scrubData(breadcrumb.data);
	if (typeof breadcrumb.message === 'string') next.message = scrubText(breadcrumb.message);

	return next;
}

/** `beforeSend` and `beforeSendTransaction`: the URL, the Referer, the breadcrumbs, the transaction name and its spans. */
export function scrubEvent<E extends Event>(event: E): E {
	const next: E = { ...event };
	if (event.request) {
		const request = { ...event.request };
		if (request.url) request.url = scrubUrl(request.url);
		if (request.query_string) {
			request.query_string =
				typeof request.query_string === 'string'
					? scrubQuery(request.query_string)
					: request.query_string;
		}
		if (request.headers) {
			const headers: Record<string, string> = {};
			for (const [name, value] of Object.entries(request.headers)) {
				headers[name] = /^(referer|referrer|origin)$/i.test(name) ? scrubUrl(value) : value;
			}
			request.headers = headers;
		}
		next.request = request;
	}
	if (event.transaction) next.transaction = scrubText(event.transaction);
	if (event.breadcrumbs) next.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);
	if (event.type === 'transaction' && event.spans) {
		next.spans = event.spans.map((span) => ({
			...span,
			description: span.description ? scrubText(span.description) : span.description,
			data: scrubData(span.data ?? {}) as typeof span.data,
		}));
	}

	return next;
}
