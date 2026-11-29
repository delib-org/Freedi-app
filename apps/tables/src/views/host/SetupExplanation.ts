import m from 'mithril';
import {
	TABLE_ASSIGNMENT_EXPLANATION_CONTENT_MAX_LENGTH,
	TABLE_ASSIGNMENT_TITLE_MAX_LENGTH,
} from '@freedi/shared-types';
import { logError } from '@freedi/shared-utils';
import { t } from '@/lib/i18n';
import { ExplanationImageRefused, uploadExplanationImage } from '@/lib/explanationUpload';
import { emptyExplanationDraft } from '@/logic/explanation';
import type { ExplanationDraft } from '@/logic/explanation';
import {
	EXPLANATION_IMAGE_ACCEPT,
	altFromFileName,
	explanationImageProblem,
	imageFilesFrom,
	insertMarkdownImage,
} from '@/logic/explanationImage';
import { renderMarkdown } from '@/logic/markdown';
import type { SetupDraft } from '@/logic/setupDraft';
import { ImageDropZone } from '@/components/ImageDropZone';

export interface SetupExplanationAttrs {
	draft: Pick<SetupDraft, 'explanation'>;
	onChange: (patch: Pick<SetupDraft, 'explanation'>) => void;
	/** The session pictures are stored under; null until the gathering has its name. */
	sessionId: string | null;
	/** Distinguishes two editors on one page (Setup and the Fix details dialog never share one). */
	idPrefix?: string;
}

const OPERATION = 'tables.host.explanationPicture';
const KEY = 'tableAssignment.setup.explanation';

type Target = 'hero' | 'inline';

/** The refusal or failure of one upload, as a message key. */
function uploadErrorKey(error: unknown): string {
	if (error instanceof ExplanationImageRefused) {
		return error.problem === 'size' ? `${KEY}.error.size` : `${KEY}.error.type`;
	}

	return `${KEY}.error.upload`;
}

/**
 * "Explanation page": one optional page of title, formatted text and pictures that guests read
 * before they give their name. Pictures arrive by drag and drop (onto the top picture, or into
 * the text where they become markdown pictures), with a file picker for keyboards and phones.
 */
export const SetupExplanation: m.ClosureComponent<SetupExplanationAttrs> = () => {
	let preview = false;
	let confirmingRemove = false;
	let textOver = false;
	let textArea: HTMLTextAreaElement | null = null;
	let picker: HTMLInputElement | null = null;
	const uploading: Record<Target, boolean> = { hero: false, inline: false };
	const errors: Record<Target, string | null> = { hero: null, inline: null };
	let renderedSource: string | null = null;
	let renderedHtml = '';

	function html(source: string): string {
		if (source !== renderedSource) {
			renderedSource = source;
			renderedHtml = renderMarkdown(source);
		}

		return renderedHtml;
	}

	async function upload(
		attrs: SetupExplanationAttrs,
		file: File,
		target: Target,
	): Promise<string | null> {
		const { sessionId } = attrs;

		if (sessionId === null) return null;
		errors[target] = null;
		const problem = explanationImageProblem(file);

		if (problem !== null) {
			errors[target] = uploadErrorKey(new ExplanationImageRefused(problem));
			m.redraw();

			return null;
		}
		uploading[target] = true;
		m.redraw();
		try {
			return await uploadExplanationImage(sessionId, file);
		} catch (error) {
			logError(error, { operation: OPERATION, metadata: { sessionId, target } });
			errors[target] = uploadErrorKey(error);

			return null;
		} finally {
			uploading[target] = false;
			m.redraw();
		}
	}

	function update(attrs: SetupExplanationAttrs, patch: Partial<ExplanationDraft>): void {
		const current = attrs.draft.explanation ?? emptyExplanationDraft();

		attrs.onChange({ explanation: { ...current, ...patch } });
	}

	async function setHero(attrs: SetupExplanationAttrs, file: File): Promise<void> {
		const url = await upload(attrs, file, 'hero');

		if (url) update(attrs, { heroImageUrl: url });
	}

	/** A picture dropped, pasted or picked for the text lands as a markdown picture at the caret. */
	async function insertPicture(attrs: SetupExplanationAttrs, file: File): Promise<void> {
		const url = await upload(attrs, file, 'inline');

		if (!url) return;
		const content = attrs.draft.explanation?.content ?? '';
		const next = insertMarkdownImage(
			content,
			textArea?.selectionStart ?? content.length,
			url,
			altFromFileName(file.name),
		);

		update(attrs, { content: next.content });
		requestAnimationFrame(() => {
			textArea?.focus();
			textArea?.setSelectionRange(next.caret, next.caret);
		});
	}

	function takeTextFiles(attrs: SetupExplanationAttrs, files: ArrayLike<File> | null): boolean {
		const [first] = imageFilesFrom(files);

		if (!first) return false;
		void insertPicture(attrs, first);

		return true;
	}

	function textField(
		attrs: SetupExplanationAttrs,
		page: ExplanationDraft,
		noSession: boolean,
	): m.Vnode {
		const id = `${attrs.idPrefix ?? 'setup'}-explanation-text`;

		return m('.field', [
			m('.explanation-editor__bar', [
				m('label.field__label.field__label--small', { for: id }, t(`${KEY}.content`)),
				m('.explanation-editor__toggle', [
					m(
						'button.explanation-editor__tab',
						{ type: 'button', 'aria-pressed': String(!preview), onclick: () => (preview = false) },
						t(`${KEY}.edit`),
					),
					m(
						'button.explanation-editor__tab',
						{ type: 'button', 'aria-pressed': String(preview), onclick: () => (preview = true) },
						t(`${KEY}.preview`),
					),
				]),
			]),
			preview
				? m('.explanation-editor__preview.rich-text', { dir: 'auto' }, m.trust(html(page.content)))
				: m('textarea.field__input.explanation-editor__text', {
						id,
						dir: 'auto',
						value: page.content,
						maxlength: TABLE_ASSIGNMENT_EXPLANATION_CONTENT_MAX_LENGTH,
						'aria-describedby': `${id}-hint`,
						class: textOver ? 'explanation-editor__text--over' : '',
						oncreate: ({ dom }: m.VnodeDOM) => {
							textArea = dom as HTMLTextAreaElement;
						},
						oninput: (event: Event) =>
							update(attrs, { content: (event.target as HTMLTextAreaElement).value }),
						ondragover: (event: DragEvent) => {
							if (noSession || !event.dataTransfer?.types.includes('Files')) return;
							event.preventDefault();
							textOver = true;
						},
						ondragleave: () => {
							textOver = false;
						},
						ondrop: (event: DragEvent) => {
							textOver = false;
							if (!noSession && takeTextFiles(attrs, event.dataTransfer?.files ?? null)) {
								event.preventDefault();
							}
						},
						onpaste: (event: ClipboardEvent) => {
							if (!noSession && takeTextFiles(attrs, event.clipboardData?.files ?? null)) {
								event.preventDefault();
							}
						},
					}),
			m(
				'span.field__hint',
				{ id: `${id}-hint` },
				t(noSession ? `${KEY}.needName` : `${KEY}.contentHint`),
			),
			m(
				'button.btn.btn--outline.explanation-editor__pick',
				{
					type: 'button',
					disabled: noSession || uploading.inline,
					onclick: () => picker?.click(),
				},
				t(`${KEY}.addPicture`),
			),
			m('input.visually-hidden', {
				type: 'file',
				accept: EXPLANATION_IMAGE_ACCEPT,
				tabindex: -1,
				'aria-hidden': 'true',
				oncreate: ({ dom }: m.VnodeDOM) => {
					picker = dom as HTMLInputElement;
				},
				onchange: (event: Event) => {
					const target = event.target as HTMLInputElement;

					takeTextFiles(attrs, target.files);
					target.value = '';
				},
			}),
			errors.inline ? m('p.notice.notice--error', { role: 'alert' }, t(errors.inline)) : null,
			uploading.inline ? m('p.field__hint', { role: 'status' }, t(`${KEY}.uploading`)) : null,
		]);
	}

	function removeBlock(attrs: SetupExplanationAttrs): m.Vnode {
		if (!confirmingRemove) {
			return m(
				'button.btn.btn--outline',
				{ type: 'button', onclick: () => (confirmingRemove = true) },
				t(`${KEY}.remove`),
			);
		}

		return m('.explanation-editor__remove', { role: 'group', 'aria-label': t(`${KEY}.remove`) }, [
			m('p.setup__text', t(`${KEY}.removeAsk`)),
			m('.explanation-editor__actions', [
				m(
					'button.btn.btn--danger',
					{
						type: 'button',
						onclick: () => {
							confirmingRemove = false;
							preview = false;
							attrs.onChange({ explanation: null });
						},
					},
					t(`${KEY}.removeConfirm`),
				),
				m(
					'button.btn.btn--outline',
					{ type: 'button', onclick: () => (confirmingRemove = false) },
					t(`${KEY}.removeKeep`),
				),
			]),
		]);
	}

	return {
		view({ attrs }) {
			const page = attrs.draft.explanation;
			const noSession = attrs.sessionId === null;
			const prefix = attrs.idPrefix ?? 'setup';

			return m('section.setup__card.explanation-editor', [
				m('h2.setup__heading', t(KEY)),
				m('p.setup__text', t(`${KEY}.lead`)),
				page === null
					? m(
							'button.btn.btn--outline',
							{
								type: 'button',
								onclick: () => attrs.onChange({ explanation: emptyExplanationDraft() }),
							},
							t(`${KEY}.add`),
						)
					: [
							m('label.field', [
								m('span.field__label.field__label--small', t(`${KEY}.title`)),
								m('input.field__input', {
									type: 'text',
									dir: 'auto',
									value: page.title,
									required: true,
									maxlength: TABLE_ASSIGNMENT_TITLE_MAX_LENGTH,
									oninput: (event: Event) =>
										update(attrs, { title: (event.target as HTMLInputElement).value }),
								}),
							]),
							m('.field', [
								m('span.field__label.field__label--small', t(`${KEY}.hero`)),
								m(ImageDropZone, {
									id: `${prefix}-explanation-hero`,
									imageUrl: page.heroImageUrl,
									imageAlt: '',
									uploading: uploading.hero,
									errorKey: errors.hero,
									disabledHintKey: noSession ? `${KEY}.needName` : null,
									onFile: (file: File) => void setHero(attrs, file),
									onRemove: () => update(attrs, { heroImageUrl: '' }),
								}),
							]),
							textField(attrs, page, noSession),
							removeBlock(attrs),
						],
			]);
		},
	};
};
