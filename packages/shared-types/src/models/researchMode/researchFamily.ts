import { StatementType } from '../TypeEnums';
import type { Statement } from '../statement/StatementTypes';

/** How many other documents one person may suggest under one question. */
export const MAX_DOCUMENTS_PER_PERSON = 3;

/** What has to happen to a document's parent before a sister can join it. */
export type MotherQuestionCase =
	/** The parent is a question in its own words: sisters go under it. */
	| 'ready'
	/** The parent is a question that only repeats the title: someone must word it. */
	| 'needs-wording'
	/** The parent is not a question: one is made in the document's place. */
	| 'needs-question';

type FamilyFields = Pick<Statement, 'statementId' | 'researchFirstDocumentId'>;

/** The first document of a family: its access and its Research Mode settings count for all. */
export function firstDocumentOf(member: FamilyFields): string {
	return member.researchFirstDocumentId ?? member.statementId;
}

function plain(text: string | undefined): string {
	return (text ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * A question made only to hold one document: Sign's home screen names it after
 * the document. Once a second document is under it, it is a real question.
 */
export function isPlaceholderQuestion(
	question: Pick<Statement, 'statement'>,
	documents: ReadonlyArray<Pick<Statement, 'statement' | 'researchIsDraft'>>,
): boolean {
	const published = documents.filter((document) => document.researchIsDraft !== true);
	if (published.length > 1) return false;
	const asked = plain(question.statement);

	return asked === '' || published.some((document) => plain(document.statement) === asked);
}

export function motherQuestionCase(
	parent: Pick<Statement, 'statement' | 'statementType'> | undefined,
	documents: ReadonlyArray<Pick<Statement, 'statement' | 'researchIsDraft'>>,
): MotherQuestionCase {
	if (parent?.statementType !== StatementType.question) return 'needs-question';

	return isPlaceholderQuestion(parent, documents) ? 'needs-wording' : 'ready';
}

/** A draft is seen by its author only; a hidden document by nobody. */
export function isDocumentVisibleTo(
	member: Pick<Statement, 'creatorId' | 'researchIsDraft' | 'hide'>,
	viewerId: string | undefined,
): boolean {
	if (member.researchIsDraft === true) return viewerId !== undefined && member.creatorId === viewerId;

	return member.hide !== true;
}

/** Best rated first; equal ones keep the order they were written in. */
export function rankDocuments<T extends { consensus?: number; createdAt: number }>(documents: readonly T[]): T[] {
	return [...documents].sort(
		(a, b) => (b.consensus ?? 0) - (a.consensus ?? 0) || a.createdAt - b.createdAt,
	);
}

/** Documents one person still has the right to suggest under a question. */
export function documentsLeft(
	documents: ReadonlyArray<Pick<Statement, 'creatorId' | 'researchFirstDocumentId'>>,
	userId: string,
): number {
	const suggested = documents.filter(
		(document) => document.researchFirstDocumentId !== undefined && document.creatorId === userId,
	).length;

	return Math.max(0, MAX_DOCUMENTS_PER_PERSON - suggested);
}
