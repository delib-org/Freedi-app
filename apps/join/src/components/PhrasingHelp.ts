import m from 'mithril';
import { t } from '@/lib/i18n';
import type { PhrasingController } from '@/lib/phrasing/phrasingController';
import type { PhrasingDraft } from '@/lib/phrasing/phrasingState';

/** 'use' leaves the wording ready to add; 'edit' puts the cursor in it. */
export type PhrasingApplyMode = 'use' | 'edit';

interface PhrasingHelpAttrs {
	controller: PhrasingController;
	/** The text in the modal right now. */
	text: string;
	/** The question being answered, as context for the wording. */
	parentTitle?: string;
	/** False when the host turned the help off for this question. */
	isOffered: boolean;
	/** Put the proposal in the modal's text field. Nothing here publishes. */
	onApply: (wording: PhrasingDraft, mode: PhrasingApplyMode) => void;
}

function renderWording(label: string, wording: PhrasingDraft, isSuggested: boolean): m.Children {
	return m('.phrasing__wording', { class: isSuggested ? 'phrasing__wording--suggested' : '' }, [
		m('span.phrasing__label', label),
		m('p.phrasing__text', { dir: 'auto' }, wording.title),
		wording.description ? m('p.phrasing__text', { dir: 'auto' }, wording.description) : null,
	]);
}

/**
 * "Make it clear and neutral": the entry point, the wait, the before/after
 * proposal and the notes. Same behaviour as the main app's and MC's
 * PhrasingHelp; the modal owns the text and this never submits.
 */
export const PhrasingHelp: m.Component<PhrasingHelpAttrs> = {
	view(vnode) {
		const { controller, text, parentTitle, isOffered, onApply } = vnode.attrs;
		const { status, original, proposal } = controller.getState();
		const isMidRequest = status === 'loading' || status === 'proposal';
		if (!isOffered && !isMidRequest) return null;

		const ask = (): void => controller.ask(text, parentTitle);

		if (status === 'loading') {
			return m('.phrasing', { role: 'status', 'data-testid': 'phrasing-loading' }, [
				m('span.phrasing__note', t('phrasing.loading')),
				m(
					'button.phrasing__link',
					{ type: 'button', 'data-testid': 'phrasing-cancel', onclick: controller.cancel },
					t('form.cancel'),
				),
			]);
		}

		if (status === 'proposal' && original && proposal) {
			const apply = (mode: PhrasingApplyMode): void => {
				onApply(proposal, mode);
				controller.closeProposal();
			};

			return m(
				'section.phrasing.phrasing--proposal',
				{ 'aria-label': t('phrasing.name'), 'data-testid': 'phrasing-proposal' },
				[
					m('p.phrasing__intro', t('phrasing.intro')),
					renderWording(t('phrasing.yours'), original, false),
					renderWording(t('phrasing.suggested'), proposal, true),
					m('.phrasing__actions', [
						m(
							'button.btn.btn--primary.btn--small',
							{ type: 'button', 'data-testid': 'phrasing-use', onclick: () => apply('use') },
							t('phrasing.use'),
						),
						m(
							'button.btn.btn--secondary.btn--small',
							{ type: 'button', 'data-testid': 'phrasing-edit', onclick: () => apply('edit') },
							t('phrasing.edit'),
						),
						m(
							'button.phrasing__link',
							{ type: 'button', 'data-testid': 'phrasing-keep', onclick: controller.closeProposal },
							t('phrasing.keep'),
						),
					]),
				],
			);
		}

		if (status === 'unavailable') {
			return m(
				'.phrasing',
				{ role: 'status', 'data-testid': 'phrasing-unavailable' },
				m('span.phrasing__note', t('phrasing.unavailable')),
			);
		}

		if (status === 'error') {
			return m('.phrasing', { role: 'alert', 'data-testid': 'phrasing-error' }, [
				m('span.phrasing__note', t('phrasing.error')),
				m(
					'button.phrasing__link',
					{ type: 'button', 'data-testid': 'phrasing-retry', onclick: ask },
					t('phrasing.retry'),
				),
			]);
		}

		return m('.phrasing', [
			status === 'same'
				? m(
						'p.phrasing__note',
						{ role: 'status', 'data-testid': 'phrasing-same' },
						t('phrasing.same'),
					)
				: null,
			m(
				'button.phrasing__ask',
				{
					type: 'button',
					'data-testid': 'phrasing-ask',
					disabled: !controller.canAsk(text),
					onclick: ask,
				},
				[m('span', { 'aria-hidden': 'true' }, '✨'), ' ', t('phrasing.ask')],
			),
		]);
	},
};
