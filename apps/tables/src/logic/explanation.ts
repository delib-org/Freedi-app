import {
	TABLE_ASSIGNMENT_EXPLANATION_CONTENT_MAX_LENGTH,
	TABLE_ASSIGNMENT_TITLE_MAX_LENGTH,
} from '@freedi/shared-types';
import type {
	TableAssignment,
	TableAssignmentExplanationPage,
	TablesFixDetailsRequest,
} from '@freedi/shared-types';
import type { ParticipantStage } from '@/logic/participantStage';

/** The explanation page (דף הסבר) as the host edits it: text fields stay strings while typed. */
export interface ExplanationDraft {
	title: string;
	/** Markdown, pictures included as `![alt](https://...)`. */
	content: string;
	/** '' while there is no top picture. */
	heroImageUrl: string;
}

export type ExplanationProblem = 'title' | 'length';

export function emptyExplanationDraft(): ExplanationDraft {
	return { title: '', content: '', heroImageUrl: '' };
}

/** The draft of a stored page; null when the session has none. */
export function explanationDraftFrom(
	page: TableAssignmentExplanationPage | undefined,
): ExplanationDraft | null {
	return page
		? { title: page.title, content: page.content, heroImageUrl: page.heroImageUrl ?? '' }
		: null;
}

/** What stops the page from being saved: it needs a title, and the text has a cap. */
export function explanationProblem(draft: ExplanationDraft | null): ExplanationProblem | null {
	if (draft === null) return null;
	const title = draft.title.trim();

	if (title === '' || title.length > TABLE_ASSIGNMENT_TITLE_MAX_LENGTH) return 'title';

	return draft.content.length > TABLE_ASSIGNMENT_EXPLANATION_CONTENT_MAX_LENGTH ? 'length' : null;
}

/** The page the server stores; null (no page) removes it there. */
export function explanationFromDraft(
	draft: ExplanationDraft | null,
): TableAssignmentExplanationPage | null {
	if (draft === null || explanationProblem(draft) !== null) return null;
	const heroImageUrl = draft.heroImageUrl.trim();

	return {
		title: draft.title.trim(),
		content: draft.content,
		...(heroImageUrl !== '' && { heroImageUrl }),
	};
}

function samePage(
	a: TableAssignmentExplanationPage | null,
	b: TableAssignmentExplanationPage | undefined,
): boolean {
	if (a === null || b === undefined) return a === null && b === undefined;

	return (
		a.title === b.title &&
		a.content === b.content &&
		(a.heroImageUrl ?? '') === (b.heroImageUrl ?? '')
	);
}

/** Fix details sends the page only when the host changed it; `null` removes it. */
export function explanationPatch(
	session: Pick<TableAssignment, 'settings'>,
	draft: ExplanationDraft | null,
): Pick<TablesFixDetailsRequest, 'explanationPage'> {
	const page = explanationFromDraft(draft);

	return samePage(page, session.settings.explanationPage) ? {} : { explanationPage: page };
}

/** The page guests read first; undefined when the host set none. */
export function explanationOf(
	session: Pick<TableAssignment, 'settings'>,
): TableAssignmentExplanationPage | undefined {
	return session.settings.explanationPage;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const SEEN_PREFIX = 'freedi_tables_explanation_seen_';
const SEEN_VALUE = '1';

/** A convenience only: this browser pressed Continue on the page, so it is not shown again first. */
export function hasSeenExplanation(sessionId: string, store: Store): boolean {
	try {
		return store.getItem(`${SEEN_PREFIX}${sessionId}`) === SEEN_VALUE;
	} catch {
		return false;
	}
}

export function markExplanationSeen(sessionId: string, store: Store): void {
	try {
		store.setItem(`${SEEN_PREFIX}${sessionId}`, SEEN_VALUE);
	} catch {
		// Without storage the page simply shows again on the next visit.
	}
}

export interface ExplanationGate {
	session: Pick<TableAssignment, 'settings'>;
	stage: ParticipantStage;
	seen: boolean;
}

/**
 * Whether the assignment link opens the explanation page before the name screen: the host set a
 * page, the person is about to give their name (so is not registered yet), and has not pressed
 * Continue on it in this browser. Registered people never get it forced; they reopen it by link.
 */
export function showsExplanationFirst({ session, stage, seen }: ExplanationGate): boolean {
	return explanationOf(session) !== undefined && stage === 'name' && !seen;
}

/**
 * Whether the explanation page can be opened at all: the host set one and the gathering is past
 * its draft and not over. After registration closes only the registered may read it again.
 */
export function canReadExplanation(
	session: Pick<TableAssignment, 'settings' | 'status'>,
	registered: boolean,
): boolean {
	if (explanationOf(session) === undefined) return false;
	if (session.status === 'draft' || session.status === 'ended') return false;

	return registered || session.status === 'registrationOpen' || session.status === 'published';
}
