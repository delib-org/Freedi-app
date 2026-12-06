import m from 'mithril';
import { t } from '@/lib/i18n';
import { createSuggestion, getQuestion } from '@/lib/store';
import { logError } from '@/lib/logError';
import { composeDraftText } from '@/lib/improveSuggestion';
import {
	createPhrasingController,
	type PhrasingController,
} from '@/lib/phrasing/phrasingController';
import { isPhrasingHelpEnabled, type PhrasingDraft } from '@/lib/phrasing/phrasingState';
import { PhrasingHelp, type PhrasingApplyMode } from '@/components/PhrasingHelp';
import { getRtdb } from '@/lib/firebase';
import {
	startBroadcast,
	updateBroadcastText,
	stopBroadcast,
	isBroadcasting,
	getMyRecentReactions,
	getWatcherCount,
} from '@/lib/liveDrafts';

interface AddSuggestionModalAttrs {
	onClose: () => void;
	/** When true, the submission goes through the organizer Cloud Function and
	 *  carries the organizer badge. When false, it joins the crowd list as a
	 *  regular participant suggestion — which admins can opt into when the
	 *  question allows participant additions. */
	asOrganizer: boolean;
}

let text = '';
let submitting = false;
let shareLive = false;
let phrasing: PhrasingController | null = null;

const TEXTAREA_ID = 'organizer-suggestion-text';

/** Every change to the draft goes through here, typed or applied: the live
 *  broadcast follows it, and phrasing help forgets what it said about the old
 *  text. */
function setText(next: string): void {
	text = next;
	if (isBroadcasting()) updateBroadcastText(text);
	phrasing?.textEdited();
}

/** Put the proposed wording in the textarea. Never submits. 'edit' also moves
 *  the cursor to the end of it, once Mithril has painted the new value. */
function applyWording(wording: PhrasingDraft, mode: PhrasingApplyMode): void {
	setText(composeDraftText(wording.title, wording.description));
	if (mode !== 'edit') return;

	requestAnimationFrame(() => {
		const field = document.getElementById(TEXTAREA_ID);
		if (!(field instanceof HTMLTextAreaElement)) return;
		field.focus();
		field.setSelectionRange(field.value.length, field.value.length);
	});
}

// Live broadcast covers NEW suggestions only — EditSuggestionModal is
// intentionally out of scope (edits are quick fixes, not table work).
export const AddSuggestionModal: m.Component<AddSuggestionModalAttrs> = {
	oninit() {
		text = '';
		submitting = false;
		shareLive = false;
		phrasing = createPhrasingController(() => m.redraw());
	},

	onremove() {
		// Single hook covering every exit path: cancel, overlay click,
		// submit-close, and route change unmounting the parent view.
		if (isBroadcasting()) void stopBroadcast();
		phrasing?.dispose();
		phrasing = null;
	},

	view(vnode) {
		const { onClose, asOrganizer } = vnode.attrs;
		const canSubmit = !submitting && text.trim().length > 0;
		const question = getQuestion();
		const liveAvailable =
			question?.statementSettings?.enableLiveDraftBroadcast === true && getRtdb() !== null;
		// Copy follows the chosen mode, not the user's role: an admin posting
		// as a participant gets the neutral crowd-list framing.
		const titleKey = asOrganizer ? 'admin.add_suggestion' : 'solutions.add_suggestion';
		const placeholderKey = asOrganizer
			? 'admin.suggestion_placeholder'
			: 'solutions.add_suggestion_placeholder';
		const submitKey = asOrganizer ? 'admin.submit' : 'solutions.add_suggestion_submit';

		return m(
			'.modal__overlay',
			{
				onclick: (e: Event) => {
					if (e.target === e.currentTarget) onClose();
				},
			},
			[
				m('.modal__body', [
					m('h2.modal__title', t(titleKey)),

					m('.modal__field', [
						m('label.modal__label', { for: TEXTAREA_ID }, t(placeholderKey)),
						m('textarea.modal__input', {
							id: TEXTAREA_ID,
							rows: 4,
							value: text,
							oninput: (e: InputEvent) => setText((e.target as HTMLTextAreaElement).value),
						}),
						m('.modal__hint', t('solutions.format_hint')),
						phrasing
							? m(PhrasingHelp, {
									controller: phrasing,
									text,
									parentTitle: question?.statement || undefined,
									isOffered: isPhrasingHelpEnabled(question?.statementSettings),
									onApply: applyWording,
								})
							: null,
					]),

					liveAvailable
						? m('label.modal__live-toggle', [
								m('input[type=checkbox]', {
									checked: shareLive,
									onchange: (e: Event) => {
										shareLive = (e.target as HTMLInputElement).checked;
										if (shareLive) void startBroadcast(text);
										else void stopBroadcast();
									},
								}),
								m('span.modal__live-toggle-dot', { 'aria-hidden': 'true' }),
								m('.modal__live-toggle-copy', [
									m('span.modal__live-toggle-label', t('live.share_toggle')),
									m('span.modal__live-toggle-hint', t('live.share_hint')),
								]),
							])
						: null,

					renderLiveStatus(),

					m('.modal__actions', [
						m('button.btn.btn--secondary.btn--small', { onclick: onClose }, t('form.cancel')),
						m(
							'button.btn.btn--primary.btn--small',
							{
								disabled: !canSubmit,
								onclick: () => handleSubmit(onClose, asOrganizer),
							},
							submitting ? t('form.submitting') : t(submitKey),
						),
					]),
				]),
			],
		);
	},
};

/** While broadcasting, show the writer what is coming back from the table:
 *  how many people have the watch view open, and the cheers landing on their
 *  draft. Reactions were previously visible only to other watchers — the one
 *  person being cheered saw nothing.
 *
 *  Both halves used to draw their own strip in this slot; they share one here
 *  so the composer doesn't stack two identical panels.
 *
 *  Cheers are keyed by reactor *and* timestamp on purpose: a reactor swapping
 *  👍 for 🔥 keeps the same uid, and a stable key would reuse the DOM node and
 *  swallow the pop-in animation. A fresh key means every cheer lands visibly. */
function renderLiveStatus(): m.Children {
	if (!isBroadcasting()) return null;

	const watcherCount = getWatcherCount();
	const cheers = getMyRecentReactions();

	const watchText =
		watcherCount === 0
			? t('live.status.broadcasting')
			: watcherCount === 1
				? t('live.watching.one')
				: t('live.watching.many', { count: String(watcherCount) });

	return m('.modal__live-status', { role: 'status', 'aria-live': 'polite' }, [
		m('.modal__live-status-row', [
			m('span.modal__live-status-eye', { 'aria-hidden': 'true' }, watcherCount > 0 ? '👀' : '📡'),
			m('span.modal__live-status-text', watchText),
		]),
		cheers.length > 0
			? m('.modal__cheers.modal__cheers--inline', [
					m('span.modal__cheers-label', t('live.cheers')),
					m(
						'.modal__cheers-list',
						cheers.map((cheer) =>
							m('span.modal__cheer', { key: `${cheer.reactorId}:${cheer.timestamp}` }, [
								m('span.modal__cheer-emoji', cheer.emoji),
								m('span.modal__cheer-name', cheer.displayName),
							]),
						),
					),
				])
			: null,
	]);
}

async function handleSubmit(onClose: () => void, asOrganizer: boolean): Promise<void> {
	const trimmed = text.trim();
	if (!trimmed || submitting) return;

	submitting = true;
	m.redraw();

	try {
		await createSuggestion(trimmed, asOrganizer);
		// End the live session before closing so watchers see the draft
		// vanish the moment the real suggestion card appears.
		if (isBroadcasting()) await stopBroadcast();
		onClose();
	} catch (err) {
		logError(err, {
			operation: 'AddSuggestionModal.handleSubmit',
			statementId: getQuestion()?.statementId,
			metadata: { asOrganizer },
		});
	} finally {
		submitting = false;
		m.redraw();
	}
}
