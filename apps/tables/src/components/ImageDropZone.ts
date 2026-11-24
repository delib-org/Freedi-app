import m from 'mithril';
import { t } from '@/lib/i18n';
import { EXPLANATION_IMAGE_ACCEPT, imageFilesFrom } from '@/logic/explanationImage';

export interface ImageDropZoneAttrs {
	/** Unique on the page: ties the well to its hint. */
	id: string;
	imageUrl: string;
	/** Text of the picture for people who cannot see it. */
	imageAlt: string;
	uploading: boolean;
	/** Message key of the last refusal or failure; the text the host typed stays put. */
	errorKey: string | null;
	/** Why the zone cannot take a picture yet (e.g. the gathering has no name); null when it can. */
	disabledHintKey: string | null;
	onFile: (file: File) => void;
	onRemove: () => void;
}

/**
 * A picture well: drag a file onto it, or press it to pick one (the keyboard and phone way).
 * Never a bare address field: the host drops a picture, the app stores it.
 */
export const ImageDropZone: m.ClosureComponent<ImageDropZoneAttrs> = () => {
	let over = false;
	let input: HTMLInputElement | null = null;

	function takeFiles(files: ArrayLike<File> | null, attrs: ImageDropZoneAttrs): void {
		const [first] = imageFilesFrom(files);

		if (first) attrs.onFile(first);
	}

	return {
		view({ attrs }) {
			const disabled = attrs.disabledHintKey !== null || attrs.uploading;
			const hintId = `${attrs.id}-hint`;

			return m('.drop-zone', [
				m(
					'button.drop-zone__well',
					{
						type: 'button',
						class: over ? 'drop-zone__well--over' : '',
						disabled,
						'aria-describedby': hintId,
						onclick: () => input?.click(),
						ondragover: (event: DragEvent) => {
							if (disabled) return;
							event.preventDefault();
							over = true;
						},
						ondragleave: () => {
							over = false;
						},
						ondrop: (event: DragEvent) => {
							over = false;
							if (disabled) return;
							event.preventDefault();
							takeFiles(event.dataTransfer?.files ?? null, attrs);
						},
					},
					[
						attrs.imageUrl
							? m('img.drop-zone__image', { src: attrs.imageUrl, alt: attrs.imageAlt })
							: null,
						m(
							'span',
							attrs.uploading
								? t('tableAssignment.setup.explanation.uploading')
								: t(
										attrs.imageUrl
											? 'tableAssignment.setup.explanation.replacePicture'
											: 'tableAssignment.setup.explanation.dropPicture',
									),
						),
					],
				),
				m('input.visually-hidden', {
					type: 'file',
					accept: EXPLANATION_IMAGE_ACCEPT,
					tabindex: -1,
					'aria-hidden': 'true',
					oncreate: ({ dom }: m.VnodeDOM) => {
						input = dom as HTMLInputElement;
					},
					onchange: (event: Event) => {
						const target = event.target as HTMLInputElement;

						takeFiles(target.files, attrs);
						target.value = '';
					},
				}),
				m(
					'span.drop-zone__hint',
					{ id: hintId },
					t(attrs.disabledHintKey ?? 'tableAssignment.setup.explanation.pictureHint'),
				),
				attrs.errorKey ? m('p.notice.notice--error', { role: 'alert' }, t(attrs.errorKey)) : null,
				attrs.imageUrl
					? m('.drop-zone__actions', [
							m(
								'button.btn.btn--outline',
								{ type: 'button', disabled: attrs.uploading, onclick: attrs.onRemove },
								t('tableAssignment.setup.explanation.removePicture'),
							),
						])
					: null,
			]);
		},
	};
};
