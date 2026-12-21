import m from 'mithril';
import {
	NEEDS_PART,
	NEEDS_RAW_NEED_MAX_CHARS,
	NEEDS_REFUSAL,
	checkRawNeedText,
	flattenWhitespace,
} from '@freedi/shared-types';
import type { ClassNeedsGame, ClassRawNeed } from '@freedi/shared-types';
import '@/styles/needs/write.scss';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { clockView } from '@/lib/needs/clockView';
import { watchMyNeed } from '@/lib/needs/myDocs';
import type { Mine } from '@/lib/needs/myDocs';
import { keepDraft, readDraft, sendNeed } from '@/lib/needs/needDraft';
import { captureException } from '@/lib/sentry';
import { NeedsFrame } from '../NeedsFrame';
import { partMarker } from '../partMarker';
import type { NeedsStepAttrs } from '../stepScreen';

/**
 * The writing part of step 5 (S5b): one sentence, sent by a button and open to change until the
 * time ends. An unsent text is not lost: the next step sends it (needDraft.ts).
 */

const RETRY_MS = 3_000;
const PROMPT_ID = 'needs-write-prompt';
const HINT_ID = 'needs-write-hint';

type Status = 'idle' | 'sending' | 'retrying' | 'refused' | 'failed';

interface WriteState {
	mainId: string;
	/** What the student typed on this screen, or null while it shows what they sent. */
	text: string | null;
	/** What the server took from this screen; the saved doc says the same a moment later. */
	sent: string | null;
	status: Status;
	mine: Mine<ClassRawNeed>;
	timer?: ReturnType<typeof setTimeout>;
	closed: boolean;
}

const textOf = (state: WriteState): string => state.text ?? state.mine.value?.text ?? '';

function isSent(state: WriteState): boolean {
	const sent = state.sent ?? state.mine.value?.text;

	return sent !== undefined && flattenWhitespace(textOf(state)) === sent;
}

const isOver = ({ clock }: ClassNeedsGame): boolean =>
	clockView(clock, serverNow()).mode === 'over';

function statusOf(answer: Awaited<ReturnType<typeof sendNeed>>): Status {
	if (answer.ok) return 'idle';

	return answer.reason === NEEDS_REFUSAL.language ? 'refused' : 'failed';
}

/** The network, or a server that is busy: the same text may pass in a moment. */
const PASSING_ERRORS = ['unavailable', 'deadline-exceeded', 'internal', 'cancelled'];

/** An error with no code never reached the server. */
function mayPass(error: unknown): boolean {
	const code = (error as { code?: unknown } | null)?.code;

	return typeof code !== 'string' || PASSING_ERRORS.includes(code.replace('functions/', ''));
}

/** Sends what is in the box, again and again while the network is gone. */
async function send(state: WriteState): Promise<void> {
	clearTimeout(state.timer);
	const text = textOf(state);
	const retried = state.status === 'retrying';
	if (!retried) state.status = 'sending';
	try {
		const status = statusOf(await sendNeed(state.mainId, text));
		if (state.closed) return;
		if (status === 'idle') state.sent = flattenWhitespace(text);
		// An answer about words that were changed meanwhile says nothing about the new ones.
		state.status = textOf(state) === text ? status : 'idle';
	} catch (error) {
		if (state.closed) return;
		if (!retried) captureException(error, { operation: 'needs.sendNeed', mainId: state.mainId });
		state.status = mayPass(error) ? 'retrying' : 'failed';
		if (state.status === 'retrying') {
			state.timer = setTimeout(() => void send(state), RETRY_MS);
		}
	}
	m.redraw();
}

function change(state: WriteState, text: string): void {
	clearTimeout(state.timer);
	state.text = text;
	if (state.status !== 'sending') state.status = 'idle';
	keepDraft(state.mainId, text);
}

const doneLine = (key: string): m.Vnode =>
	m('p.needs-done', { role: 'status', 'data-testid': 'needs-write-state' }, t(key));

function action(state: WriteState, over: boolean): m.Children {
	if (isSent(state)) return doneLine('needs.write.sent');
	if (over) return doneLine('needs.clock.over');
	if (state.status === 'retrying') return doneLine('needs.write.retrying');
	const sending = state.status === 'sending';

	return m(
		'button.btn.btn--primary',
		{
			type: 'button',
			'data-testid': 'need-send',
			disabled: sending || !checkRawNeedText(textOf(state)).ok,
			onclick: () => void send(state),
		},
		t(sending ? 'needs.write.sending' : 'needs.write.send'),
	);
}

function problem(status: Status): m.Children {
	if (status !== 'refused' && status !== 'failed') return null;

	return m(
		'p.needs-write__problem',
		{ role: 'alert' },
		t(status === 'refused' ? 'needs.write.refused' : 'needs.write.failed'),
	);
}

export const WriteNeed: m.Component<NeedsStepAttrs, WriteState> = {
	oninit({ attrs, state }) {
		const mainId = attrs.main.statementId;
		Object.assign(state, {
			mainId,
			text: readDraft(mainId),
			sent: null,
			status: 'idle',
			mine: watchMyNeed(mainId),
			closed: false,
		});
	},
	onremove({ state }) {
		state.closed = true;
		clearTimeout(state.timer);
		state.mine.stop();
	},
	view({ attrs: { game }, state }) {
		const over = isOver(game);

		return m(NeedsFrame, { game, action: action(state, over) }, [
			partMarker(NEEDS_PART.write),
			m('section.needs-write', [
				m('h1.needs-write__prompt', { id: PROMPT_ID }, t('needs.write.prompt')),
				m('textarea.needs-write__area', {
					dir: 'auto',
					rows: 3,
					maxlength: NEEDS_RAW_NEED_MAX_CHARS,
					'aria-labelledby': PROMPT_ID,
					'aria-describedby': HINT_ID,
					'data-testid': 'need-text',
					value: textOf(state),
					readOnly: over ? true : undefined,
					oninput: (event: Event) => change(state, (event.target as HTMLTextAreaElement).value),
				}),
				m('p.needs-write__hint', { id: HINT_ID }, t('needs.write.hint')),
				problem(state.status),
			]),
		]);
	},
};
