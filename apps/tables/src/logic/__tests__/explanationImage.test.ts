import { describe, expect, it } from 'vitest';
import { TABLE_ASSIGNMENT_EXPLANATION_IMAGE_MAX_BYTES } from '@freedi/shared-types';
import {
	altFromFileName,
	explanationImagePath,
	explanationImageProblem,
	imageFilesFrom,
	insertMarkdownImage,
} from '@/logic/explanationImage';

function file(type: string, name = 'a'): File {
	return { type, name, size: 1 } as File;
}

describe('explanationImageProblem', () => {
	it('accepts PNG, JPEG, WebP and GIF under the size limit', () => {
		for (const type of ['image/png', 'image/jpeg', 'image/webp', 'image/gif']) {
			expect(explanationImageProblem({ type, size: 1 })).toBeNull();
		}
	});

	it('refuses SVG and non-images, and a file at the limit or over', () => {
		expect(explanationImageProblem({ type: 'image/svg+xml', size: 1 })).toBe('type');
		expect(explanationImageProblem({ type: 'application/pdf', size: 1 })).toBe('type');
		expect(
			explanationImageProblem({
				type: 'image/png',
				size: TABLE_ASSIGNMENT_EXPLANATION_IMAGE_MAX_BYTES,
			}),
		).toBe('size');
	});
});

describe('explanationImagePath', () => {
	it('is under the session folder that storage.rules guards, with a fresh name', () => {
		const first = explanationImagePath('S1', 'image/png', 5);
		const second = explanationImagePath('S1', 'image/png', 5);

		expect(first).toMatch(/^tableAssignments\/S1\/explanation\/5-[a-z0-9]+\.png$/);
		expect(first).not.toBe(second);
		expect(explanationImagePath('S1', 'image/jpeg', 5)).toMatch(/\.jpg$/);
	});
});

describe('imageFilesFrom and altFromFileName', () => {
	it('keeps only pictures', () => {
		const picture = file('image/png');

		expect(imageFilesFrom([file('text/plain'), picture])).toEqual([picture]);
		expect(imageFilesFrom(null)).toEqual([]);
	});

	it('makes alt text from the file name', () => {
		expect(altFromFileName('town_hall-map.png')).toBe('town hall map');
	});
});

describe('insertMarkdownImage', () => {
	it('puts the picture on its own line at the caret and reports where the caret goes', () => {
		const result = insertMarkdownImage('Hello world', 5, 'https://x.test/a.png', 'a[b]');

		expect(result.content).toBe('Hello\n![ab](https://x.test/a.png)\n world');
		expect(result.content.slice(result.caret)).toBe('\n world');
	});

	it('adds no blank lines at the start or end of the text', () => {
		expect(insertMarkdownImage('', 0, 'https://x.test/a.png', 'a').content).toBe(
			'![a](https://x.test/a.png)',
		);
	});
});
