import { describe, expect, it } from 'vitest';
import { markedPieces } from '../markedWords';

describe('markedPieces', () => {
	it('marks every place of a word and keeps the text whole', () => {
		const text = 'bad day, bad luck';
		const pieces = markedPieces(text, ['bad']);
		expect(pieces.filter(({ marked }) => marked)).toHaveLength(2);
		expect(pieces.map((piece) => piece.text).join('')).toBe(text);
	});

	it('joins words that overlap, and marks nothing without words', () => {
		expect(markedPieces('abcd', ['abc', 'bcd'])).toEqual([{ text: 'abcd', marked: true }]);
		expect(markedPieces('abcd', ['', 'zz'])).toEqual([{ text: 'abcd', marked: false }]);
	});
});
