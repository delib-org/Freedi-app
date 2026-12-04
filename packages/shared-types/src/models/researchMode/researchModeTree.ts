import { StatementType } from '../TypeEnums';
import type { Statement } from '../statement/StatementTypes';
import { isResearchModeOn, ResearchLink } from './researchModeModel';
import { currentWordingIdOf, isEarlierWording, isUsedOutsideMode } from './researchReplacement';

/**
 * Where a statement sits in Research Mode:
 * document → paragraph (its text is the current wording) → option (a proposed
 * wording) → argument → argument…
 */

/** Work for the server: writing one of these starts a score update. */
export interface ResearchModeJob {
	kind: 'argument' | 'wording' | 'document' | 'draft';
	/** The argument to score, the wording to recompute, or the whole document. */
	targetId: string;
	/** With `document`: take in the proposals that exist (the mode was turned on). */
	admitProposals?: boolean;
	requestedAt: number;
	/** Makes every request a change, so two in one millisecond both count. */
	requestId: string;
}

export interface ResearchPlace {
	document: Statement;
	documentId: string;
	/** Or a question about the whole document, with its answers as wordings; or such an item itself. */
	paragraph: Statement;
	/** The paragraph itself (current wording) or an option (proposed wording). */
	wording: Statement;
	/** The statement asked about: the wording, or an argument below it. */
	node: Statement;
	/** The premise or consequence the statement is, or is below. */
	part?: Statement;
	/** The wording was replaced: it can be read, and nothing is added to it. */
	isEarlier: boolean;
	/** The wording is the paragraph's text now. */
	isCurrent: boolean;
}

type LoadStatement = (statementId: string) => Promise<Statement | undefined>;

interface ParagraphMeta {
	isNonInteractive?: boolean;
	isInsertionPoint?: boolean;
	removed?: boolean;
	paragraphType?: string;
}

/** What Firestore takes as a document name: no slash, not `.`, `..` or `__x__`. */
const DOCUMENT_ID = /^(?!\.\.?$)(?!__.*__$)[^/]+$/;

const HEADING_BLOCK = /^h[1-6]$/;

export function isResearchArgument(statement: Statement): boolean {
	// researchValidity is written by the server only (firestore.rules), so a
	// statement a browser wrote directly is never an argument.
	return (
		statement.statementType === StatementType.evidence && statement.researchValidity !== undefined
	);
}

/** Counts for or against its parent. Questions, premises and consequences do not. */
export function isScoredArgument(statement: Statement): boolean {
	return isResearchArgument(statement) && statement.researchLink === undefined;
}

/** A premise or a consequence: tested by itself, and shared by wordings that have it. */
export function isResearchPart({ researchLink }: Statement): boolean {
	return researchLink === ResearchLink.premise || researchLink === ResearchLink.consequence;
}

export function isResearchQuestion({ researchLink }: Statement): boolean {
	return researchLink === ResearchLink.question;
}

/** A question or a remark about the whole document. A question's answers are proposals under it. */
export function isDocumentItem(statement: Statement): boolean {
	const { researchLink, researchDocumentId, parentId } = statement;

	return (
		isResearchArgument(statement) &&
		(researchLink === ResearchLink.question || researchLink === ResearchLink.note) &&
		parentId === researchDocumentId
	);
}

export function isDocumentQuestion(statement: Statement): boolean {
	return isDocumentItem(statement) && isResearchQuestion(statement);
}

function isParagraph(statement: Statement): boolean {
	return (
		statement.statementType === StatementType.paragraph ||
		statement.doc?.isOfficialParagraph === true
	);
}

/** Headings, insertion points, closed paragraphs and empty ones are not discussed. */
export function isDiscussedParagraph(statement: Statement): boolean {
	const doc: ParagraphMeta | undefined = statement.doc;
	const blockType = statement.blockType ?? doc?.paragraphType ?? '';

	return (
		isParagraph(statement) &&
		statement.hide !== true &&
		!HEADING_BLOCK.test(blockType) &&
		doc?.isNonInteractive !== true &&
		doc?.isInsertionPoint !== true &&
		doc?.removed !== true &&
		// Old documents may lack the field
		typeof statement.statement === 'string' &&
		statement.statement.trim().length > 0
	);
}

/**
 * Find a statement's wording and document by walking up, trusting only the
 * parent links. `topParentId` is not used: for a document nested in a group it
 * names the group, and a writer can choose it.
 *
 * @returns null unless it is a live wording or argument in a document whose
 * Research Mode is on.
 */
export async function findResearchPlace(
	loadStatement: LoadStatement,
	statementId: string,
): Promise<ResearchPlace | null> {
	// Old statements may have no parent, or an id that is not a document name
	const load = async (id: unknown): Promise<Statement | undefined> =>
		typeof id === 'string' && DOCUMENT_ID.test(id) ? loadStatement(id) : undefined;

	const node = await load(statementId);
	let current = node;
	let part: Statement | undefined;
	const seen = new Set<string>();

	while (current && isResearchArgument(current) && !isDocumentItem(current)) {
		if (current.hide === true || seen.has(current.statementId)) return null;
		seen.add(current.statementId);
		if (isResearchPart(current)) {
			part = current;
			break;
		}
		current = await load(current.parentId);
	}
	if (!node || !current) return null;
	if (!part) return placeOf(load, node, current);

	// In several wordings: one that is still in the running, if there is one
	let earlier: ResearchPlace | null = null;
	for (const wordingId of part.researchPartOf ?? []) {
		const wording = await load(wordingId);
		const place = wording ? await placeOf(load, node, wording) : null;
		if (place && !place.isEarlier) return { ...place, part };
		earlier ??= place && { ...place, part };
	}

	return earlier;
}

async function placeOf(
	load: (id: unknown) => Promise<Statement | undefined>,
	node: Statement,
	wording: Statement,
): Promise<ResearchPlace | null> {
	const isItem = isDocumentItem(wording);
	if (isResearchArgument(wording) && !isItem) return null;

	// A proposal a browser wrote directly has no score: it was never admitted
	const isProposal = !isParagraph(wording) && wording.statementType === StatementType.option;
	const paragraph = isProposal ? await load(wording.parentId) : wording;
	if (isProposal && wording.researchScore === undefined) return null;
	if (!paragraph) return null;
	const isUnderQuestion = isProposal && isDocumentQuestion(paragraph) && paragraph.hide !== true;
	if (!isItem && !isUnderQuestion && !isDiscussedParagraph(paragraph)) return null;

	const isEarlier = isEarlierWording(paragraph, wording.statementId);
	const isCurrent = !isEarlier && !isItem && currentWordingIdOf(paragraph) === wording.statementId;
	// A text that is or was current stays, even when its proposal is hidden
	if (wording.hide === true && !isEarlier && !isCurrent) return null;
	if (wording !== paragraph && isUsedOutsideMode(paragraph, wording)) return null;

	const document = await load(paragraph.parentId);
	if (!document || !isResearchModeOn((document as { signSettings?: unknown }).signSettings)) {
		return null;
	}

	return { document, documentId: paragraph.parentId, paragraph, wording, node, isEarlier, isCurrent };
}
