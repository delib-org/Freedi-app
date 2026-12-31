/** A word that holds several paragraphs splits them by a new line. */
export const paragraphsOf = (text: string): string[] =>
	text.split('\n').filter((line) => line.trim() !== '');
