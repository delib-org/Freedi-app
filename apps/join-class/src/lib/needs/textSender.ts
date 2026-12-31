import m from 'mithril';
import { NEEDS_REFUSAL, flattenWhitespace } from '@freedi/shared-types';
import type { ClassNeedsRefused, ClassNeedsResponse } from '@freedi/shared-types';
import { captureException } from '../sentry';

/**
 * Sends a text the student presses to send, again and again while the network is gone. The
 * text is read when it is sent, so a change made meanwhile is what goes out.
 */

const RETRY_MS = 3_000;

/** `advised`: the text is not a need yet, and the student was told why. */
export type SendStatus = 'idle' | 'sending' | 'retrying' | 'refused' | 'advised' | 'failed';

export interface TextSender {
	status: SendStatus;
	/** Why the text on screen was refused or advised: the words to mark, or a need to start from. */
	refusal: ClassNeedsRefused | null;
	/** What the server took from this screen; the saved doc says the same a moment later. */
	sent: string | null;
	send: () => Promise<void>;
	/** The text changed: what was said about the old one no longer holds. */
	changed: () => void;
	close: () => void;
}

export interface TextSenderDeps {
	textOf: () => string;
	send: (text: string) => Promise<ClassNeedsResponse>;
	/** For the error report. */
	operation: string;
	mainId: string;
}

/** The network, or a server that is busy: the same text may pass in a moment. */
const PASSING_ERRORS = ['unavailable', 'deadline-exceeded', 'internal', 'cancelled'];

/** An error with no code never reached the server. */
function mayPass(error: unknown): boolean {
	const code = (error as { code?: unknown } | null)?.code;

	return typeof code !== 'string' || PASSING_ERRORS.includes(code.replace('functions/', ''));
}

/** The AI kept it out: bad language or a joke. */
export const isBlocked = (answer: ClassNeedsResponse): boolean =>
	!answer.ok && (answer.reason === NEEDS_REFUSAL.language || answer.reason === NEEDS_REFUSAL.joke);

function statusOf(answer: ClassNeedsResponse): SendStatus {
	if (answer.ok) return 'idle';

	if (answer.reason === NEEDS_REFUSAL.notANeed) return 'advised';

	return isBlocked(answer) ? 'refused' : 'failed';
}

export function createTextSender(deps: TextSenderDeps): TextSender {
	const { textOf, operation, mainId } = deps;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let closed = false;

	const sender: TextSender = {
		status: 'idle',
		refusal: null,
		sent: null,
		async send() {
			clearTimeout(timer);
			const text = textOf();
			const retried = sender.status === 'retrying';
			if (!retried) sender.status = 'sending';
			try {
				const answer = await deps.send(text);
				const status = statusOf(answer);
				if (closed) return;
				if (status === 'idle') sender.sent = flattenWhitespace(text);
				// An answer about words that were changed meanwhile says nothing about the new ones.
				const isSame = textOf() === text;
				sender.status = isSame ? status : 'idle';
				sender.refusal = isSame && !answer.ok ? answer : null;
			} catch (error) {
				if (closed) return;
				if (!retried) captureException(error, { operation, mainId });
				sender.status = mayPass(error) ? 'retrying' : 'failed';
				if (sender.status === 'retrying') timer = setTimeout(() => void sender.send(), RETRY_MS);
			}
			m.redraw();
		},
		changed() {
			clearTimeout(timer);
			sender.refusal = null;
			if (sender.status !== 'sending') sender.status = 'idle';
		},
		close() {
			closed = true;
			clearTimeout(timer);
		},
	};

	return sender;
}
