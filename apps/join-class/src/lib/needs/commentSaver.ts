import { NEEDS_REFUSAL, flattenWhitespace } from '@freedi/shared-types';
import type {
	ClassNeedsRefused,
	ClassNeedsResponse,
	ClassNeedsStudentRequest,
} from '@freedi/shared-types';
import { isBlocked } from './textSender';

/** A student's comments on classmates' proposals: one short text for each, sent by a button. */

export type CommentStatus = 'idle' | 'sending' | 'refused' | 'failed' | 'late';

export interface CommentDraft {
	text: string;
	status: CommentStatus;
	refusal: ClassNeedsRefused | null;
	/** What the server took from this screen; null before that. */
	sent: string | null;
}

export interface CommentSaver {
	/** key -> what is written on this phone. */
	drafts: Record<string, CommentDraft>;
	type: (key: string, text: string) => void;
	send: (key: string) => Promise<void>;
	close: () => void;
}

export interface CommentSaverDeps {
	mainId: string;
	call: (req: ClassNeedsStudentRequest) => Promise<ClassNeedsResponse>;
	onChange: () => void;
	onError: (error: unknown) => void;
}

const LATE: readonly string[] = [NEEDS_REFUSAL.notNow, NEEDS_REFUSAL.notInHand];

function statusOf(answer: ClassNeedsResponse): CommentStatus {
	if (answer.ok) return 'idle';
	if (isBlocked(answer)) return 'refused';

	return LATE.includes(answer.reason) ? 'late' : 'failed';
}

export function createCommentSaver(deps: CommentSaverDeps): CommentSaver {
	let closed = false;

	const saver: CommentSaver = {
		drafts: {},
		type(key, text) {
			const { sent = null, status } = saver.drafts[key] ?? {};
			// The press on its way ends by itself; it is told from this text when it does.
			saver.drafts[key] = {
				text,
				sent,
				refusal: null,
				status: status === 'sending' ? 'sending' : 'idle',
			};
		},
		async send(key) {
			const draft = saver.drafts[key];
			if (!draft || draft.status === 'sending') return;
			const { text } = draft;
			saver.drafts[key] = { ...draft, status: 'sending', refusal: null };
			let next: Partial<CommentDraft>;
			try {
				const answer = await deps.call({ action: 'comment', mainId: deps.mainId, key, text });
				next = {
					status: statusOf(answer),
					refusal: answer.ok ? null : answer,
					...(answer.ok ? { sent: flattenWhitespace(text) } : {}),
				};
			} catch (error) {
				deps.onError(error);
				next = { status: 'failed' };
			}
			if (closed) return;
			const now = saver.drafts[key];
			const isSame = now.text === text;
			saver.drafts[key] = {
				...now,
				...next,
				// What was said of words that changed meanwhile says nothing of the new ones.
				...(isSame ? {} : { status: 'idle', refusal: null }),
			};
			deps.onChange();
		},
		close() {
			closed = true;
		},
	};

	return saver;
}
