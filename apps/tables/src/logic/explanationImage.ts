import {
	TABLE_ASSIGNMENT_EXPLANATION_IMAGE_MAX_BYTES,
	TABLE_ASSIGNMENT_EXPLANATION_STORAGE_PREFIX,
} from '@freedi/shared-types';

/** The picture types storage.rules accepts for an explanation page (never SVG: it can carry script). */
export const EXPLANATION_IMAGE_TYPES = [
	'image/png',
	'image/jpeg',
	'image/webp',
	'image/gif',
] as const;
export type ExplanationImageType = (typeof EXPLANATION_IMAGE_TYPES)[number];

/** For a file input's `accept`. */
export const EXPLANATION_IMAGE_ACCEPT = EXPLANATION_IMAGE_TYPES.join(',');

/** Longest alt text taken from a file name. */
export const EXPLANATION_ALT_MAX_LENGTH = 100;

const RANDOM_ID_RADIX = 36;
const RANDOM_ID_START = 2;
const RANDOM_ID_END = 9;

const EXTENSIONS: Record<ExplanationImageType, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/webp': 'webp',
	'image/gif': 'gif',
};

export type ExplanationImageProblem = 'type' | 'size';

export function isExplanationImageType(type: string): type is ExplanationImageType {
	return (EXPLANATION_IMAGE_TYPES as readonly string[]).includes(type);
}

/** Why a file cannot be a picture of the page, or null when it can. */
export function explanationImageProblem(
	file: Pick<File, 'type' | 'size'>,
): ExplanationImageProblem | null {
	if (!isExplanationImageType(file.type)) return 'type';

	return file.size < TABLE_ASSIGNMENT_EXPLANATION_IMAGE_MAX_BYTES ? null : 'size';
}

/** Where a picture lives: a fresh name per upload, so storage.rules never has to replace one. */
export function explanationImagePath(
	sessionId: string,
	type: ExplanationImageType,
	now: number,
): string {
	const randomId = Math.random()
		.toString(RANDOM_ID_RADIX)
		.substring(RANDOM_ID_START, RANDOM_ID_END);
	const folder = `${TABLE_ASSIGNMENT_EXPLANATION_STORAGE_PREFIX}/${sessionId}/explanation`;

	return `${folder}/${now}-${randomId}.${EXTENSIONS[type]}`;
}

/** The picture files among dropped or pasted files, in order. */
export function imageFilesFrom(files: ArrayLike<File> | null | undefined): File[] {
	return Array.from(files ?? []).filter((file) => file.type.startsWith('image/'));
}

/** The alt text for a dropped file: its name without the extension, capped. */
export function altFromFileName(name: string): string {
	return name
		.replace(/\.[^.]+$/, '')
		.replace(/[_-]+/g, ' ')
		.trim()
		.slice(0, EXPLANATION_ALT_MAX_LENGTH);
}

/** A markdown picture at the caret, on its own line; also where the caret goes afterwards. */
export function insertMarkdownImage(
	content: string,
	caret: number,
	url: string,
	alt: string,
): { content: string; caret: number } {
	const at = Math.max(0, Math.min(caret, content.length));
	const before = content.slice(0, at);
	const after = content.slice(at);
	const image = `![${alt.replace(/[[\]]/g, '')}](${url})`;
	const leadIn = before.length === 0 || before.endsWith('\n') ? '' : '\n';
	const leadOut = after.length === 0 || after.startsWith('\n') ? '' : '\n';

	return {
		content: `${before}${leadIn}${image}${leadOut}${after}`,
		caret: before.length + leadIn.length + image.length,
	};
}
