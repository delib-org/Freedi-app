import m from 'mithril';
import {
	NEEDS_PART,
	NEEDS_REFUSAL,
	NEEDS_RAW_NEED_MAX_CHARS,
	checkRawNeedText,
	flattenWhitespace,
} from '@freedi/shared-types';
import type { ClassNeedsGame, ClassNeedsResponse, ClassRawNeed } from '@freedi/shared-types';
import '@/styles/needs/write.scss';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { clockView } from '@/lib/needs/clockView';
import { watchMyNeed } from '@/lib/needs/myDocs';
import type { Mine } from '@/lib/needs/myDocs';
import { keepDraft, readDraft, sendNeed } from '@/lib/needs/needDraft';
import { createTextSender } from '@/lib/needs/textSender';
import type { TextSender } from '@/lib/needs/textSender';
import { canUndo, noteEdit, undo, undoLogOf } from '@/lib/needs/undoHistory';
import type { UndoLog } from '@/lib/needs/undoHistory';
import { NeedsFrame } from '../NeedsFrame';
import { partMarker } from '../partMarker';
import { needAdvice, refusedText } from '../refusedText';
import type { NeedsStepAttrs } from '../stepScreen';
import { isNativeHistory, undoButton } from '../undoButton';

/**
 * The writing part of step 5 (S5b): one sentence, sent by a button and open to change until the
 * time ends. An unsent text is not lost: the next step sends it (needDraft.ts).
 */

const PROMPT_ID = 'needs-write-prompt';
const HINT_ID = 'needs-write-hint';

interface WriteState {
	mainId: string;
	/** What the student typed on this screen, or null while it shows what they sent. */
	text: string | null;
	log: UndoLog;
	sender: TextSender;
	/** How many times this student was told that the text is not a need. */
	advised: number;
	mine: Mine<ClassRawNeed>;
}

const textOf = (state: WriteState): string => state.text ?? state.mine.value?.text ?? '';

function isSent(state: WriteState): boolean {
	const sent = state.sender.sent ?? state.mine.value?.text;

	return sent !== undefined && flattenWhitespace(textOf(state)) === sent;
}

const isOver = ({ clock }: ClassNeedsGame): boolean =>
	clockView(clock, serverNow()).mode === 'over';

function keep(state: WriteState, text: string): void {
	state.text = text;
	state.sender.changed();
	keepDraft(state.mainId, text);
}

function type(state: WriteState, text: string, isNative: boolean): void {
	const edit = { before: textOf(state), after: text, now: Date.now(), isNative };
	state.log = noteEdit(state.log, edit);
	keep(state, text);
}

function stepBack(state: WriteState): void {
	const back = undo(state.log, textOf(state));
	if (!back) return;
	state.log = back.log;
	keep(state, back.text);
}

const doneLine = (key: string): m.Vnode =>
	m('p.needs-done', { role: 'status', 'data-testid': 'needs-write-state' }, t(key));

function action(state: WriteState, over: boolean): m.Children {
	if (isSent(state)) return doneLine('needs.write.sent');
	if (over) return doneLine('needs.clock.over');
	if (state.sender.status === 'retrying') return doneLine('needs.write.retrying');
	const sending = state.sender.status === 'sending';

	return m(
		'button.btn.btn--primary',
		{
			type: 'button',
			'data-testid': 'need-send',
			disabled: sending || !checkRawNeedText(textOf(state)).ok,
			onclick: () => void state.sender.send(),
		},
		t(sending ? 'needs.write.sending' : 'needs.write.send'),
	);
}

function problem(state: WriteState): m.Children {
	const { status, refusal } = state.sender;
	if (status === 'failed') {
		return m('p.needs-write__problem', { role: 'alert' }, t('needs.write.failed'));
	}
	if (!refusal) return null;
	if (status === 'refused') return refusedText(textOf(state), refusal);

	return status === 'advised' ? needAdvice(refusal, (need) => type(state, need, false)) : null;
}

/** Counts the advice, so that after it was given twice the student's own words go in. */
async function send(state: WriteState, text: string): Promise<ClassNeedsResponse> {
	const answer = await sendNeed(state.mainId, text, state.advised);
	if (!answer.ok && answer.reason === NEEDS_REFUSAL.notANeed) state.advised += 1;

	return answer;
}

export const WriteNeed: m.Component<NeedsStepAttrs, WriteState> = {
	oninit({ attrs, state }) {
		const mainId = attrs.main.statementId;
		Object.assign(state, {
			mainId,
			text: readDraft(mainId),
			log: undoLogOf(),
			advised: 0,
			sender: createTextSender({
				textOf: () => textOf(state),
				send: (text) => send(state, text),
				operation: 'needs.sendNeed',
				mainId,
			}),
			mine: watchMyNeed(mainId),
		});
	},
	onremove({ state }) {
		state.sender.close();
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
					oninput: (event: Event) =>
						type(state, (event.target as HTMLTextAreaElement).value, isNativeHistory(event)),
				}),
				problem(state),
				m('.needs-write__foot', [
					m('p.needs-write__hint', { id: HINT_ID }, t('needs.write.hint')),
					over ? null : undoButton(!canUndo(state.log, textOf(state)), () => stepBack(state)),
				]),
			]),
		]);
	},
};
