/**
 * Texts the AI drafts for a person, who edits and posts them, or does not. One
 * document per person and Sign document, so nobody can ask without limit.
 */
export type ResearchDraftRequest =
	| { kind: 'join'; sentence: string; question: string; answer: string }
	| { kind: 'premises' | 'consequences'; sentence: string; known: string[] }
	/** The question a whole document answers; `sentence` is its title. */
	| { kind: 'question'; sentence: string; document: string };

export interface ResearchDraft {
	draftId: string;
	userId: string;
	documentId: string;
	/** Of this request: an answer to an earlier one is not taken. */
	requestId: string;
	requestedAt: number;
	request: ResearchDraftRequest | null;
	/** null while it is being written. */
	result: string[] | null;
	hasFailed?: boolean;
	/** How many on this day. */
	day: string;
	count: number;
}

export function researchDraftId(documentId: string, userId: string): string {
	return `${documentId}--${userId}`;
}

/** A plain joining, for when no draft came. */
export function joinPlainly(sentence: string, answer: string): string {
	return `${sentence.trim().replace(/[.\s]+$/, '')}, ${answer.trim()}`;
}

/** The same words, whatever the spacing, capitals or final full stop. */
export function sameWords(a: string, b: string): boolean {
	const plain = (text: string): string =>
		text
			.normalize('NFKC')
			.replace(/<[^>]*>/g, ' ')
			.replace(/&nbsp;/g, ' ')
			.replace(/&lt;/g, '<')
			.replace(/&gt;/g, '>')
			.replace(/&quot;/g, '"')
			.replace(/&#39;/g, "'")
			.replace(/&amp;/g, '&')
			.replace(/\s+/g, ' ')
			.trim()
			.replace(/\s*\.$/, '')
			.toLowerCase();

	return plain(a) === plain(b);
}
