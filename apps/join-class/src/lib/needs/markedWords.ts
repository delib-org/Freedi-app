/** Pure: a student's own text cut into pieces, with the words the AI pointed at marked. */

export interface TextPiece {
	text: string;
	marked: boolean;
}

export function markedPieces(text: string, words: readonly string[]): TextPiece[] {
	const isMarked = new Array<boolean>(text.length).fill(false);
	for (const word of words.filter((one) => one !== '')) {
		for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
			isMarked.fill(true, at, at + word.length);
		}
	}
	const pieces: TextPiece[] = [];
	for (let i = 0; i < text.length; i++) {
		const last = pieces[pieces.length - 1];
		if (last && last.marked === isMarked[i]) last.text += text[i];
		else pieces.push({ text: text[i], marked: isMarked[i] });
	}

	return pieces;
}
