import { Collections, StatementType } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { db, collection, query, where, orderBy, limit } from './firebase';
import type { Unsubscribe } from './firebase';
import { resilientOnSnapshot } from './resilientListeners';
import { logError } from './logError';
import {
	FEED_CAP,
	arrivalDelayMs,
	catchUpCount,
	createQuestionFeedState,
	diffQuestionSet,
	ingestSnapshot,
	isFeedSuggestion,
	mergeFeed,
	questionSignature,
	toFeedItem,
} from './presentationFeedCore';
import type { FeedItem, QuestionFeedState } from './presentationFeedCore';

/** Suggestions read per question. Every evaluation rewrites an option doc, so
 *  raising this raises the read cost of the whole screen. */
const PER_QUESTION_LIMIT = 10;

/** How long a freshly entered item keeps its "new" emphasis. */
export const NEW_EMPHASIS_MS = 6000;

/** What the view draws: a feed item with its question's current title. */
export interface WallItem extends FeedItem {
	questionTitle: string;
	/** True while the item carries the "new" emphasis (entered animated). */
	isNew: boolean;
}

interface QuestionListener {
	unsubscribe: Unsubscribe;
	state: QuestionFeedState;
}

export interface PresentationFeed {
	/** Tell the feed which questions are visible; attaches / detaches listeners. */
	setQuestions(questions: readonly Statement[]): void;
	/** The wall, newest first, capped. */
	getWall(): WallItem[];
	destroy(): void;
}

/** One listener per visible question, merged into one wall. Does not touch the
 *  store's singleton option subscription. `onChange` fires whenever the wall
 *  may have changed (the view redraws). */
export function createPresentationFeed(onChange: () => void): PresentationFeed {
	const listeners = new Map<string, QuestionListener>();
	const current = new Map<string, FeedItem[]>();
	const titles = new Map<string, string>();
	let signature: string | null = null;

	// Arrivals waiting to enter the wall, oldest first.
	let queue: FeedItem[] = [];
	let drainTimer: number | null = null;
	let lastReleaseAt = 0;
	// optionId -> time it entered animated; drives the "new" emphasis.
	const enteredAnimated = new Map<string, number>();
	let emphasisTimer: number | null = null;
	let destroyed = false;

	function isQueued(optionId: string): boolean {
		return queue.some((q) => q.optionId === optionId);
	}

	function scheduleEmphasisEnd(): void {
		if (emphasisTimer !== null || enteredAnimated.size === 0) return;
		emphasisTimer = window.setTimeout(() => {
			emphasisTimer = null;
			const now = Date.now();
			for (const [id, at] of enteredAnimated) {
				if (now - at >= NEW_EMPHASIS_MS) enteredAnimated.delete(id);
			}
			onChange();
			scheduleEmphasisEnd();
		}, NEW_EMPHASIS_MS);
	}

	function releaseOne(animated: boolean): void {
		const next = queue.shift();
		if (!next) return;
		if (animated) {
			enteredAnimated.set(next.optionId, Date.now());
			scheduleEmphasisEnd();
		}
		lastReleaseAt = Date.now();
	}

	function drain(): void {
		drainTimer = null;
		if (destroyed || queue.length === 0) return;
		for (let i = catchUpCount(queue.length); i > 0; i--) releaseOne(false);
		releaseOne(true);
		onChange();
		scheduleDrain();
	}

	function scheduleDrain(): void {
		if (drainTimer !== null || queue.length === 0) return;
		const wait = Math.max(0, lastReleaseAt + arrivalDelayMs(queue.length) - Date.now());
		drainTimer = window.setTimeout(drain, wait);
	}

	function onSnapshotItems(questionId: string, docs: Statement[]): void {
		const listener = listeners.get(questionId);
		if (!listener) return;

		const items = docs.filter(isFeedSuggestion).map((d) => toFeedItem(d, questionId));
		const { arrivals } = ingestSnapshot(listener.state, items);
		current.set(questionId, items);

		const ids = new Set(items.map((i) => i.optionId));
		queue = queue.filter((q) => q.questionId !== questionId || ids.has(q.optionId));
		for (const arrival of arrivals) {
			if (!isQueued(arrival.optionId)) queue.push(arrival);
		}
		queue.sort((a, b) => a.createdAt - b.createdAt);

		scheduleDrain();
		onChange();
	}

	function attach(questionId: string): void {
		const q = query(
			collection(db, Collections.statements),
			where('parentId', '==', questionId),
			where('statementType', '==', StatementType.option),
			orderBy('createdAt', 'desc'),
			limit(PER_QUESTION_LIMIT),
		);
		const state = createQuestionFeedState();
		const unsubscribe = resilientOnSnapshot(
			`presentation:${questionId}`,
			q,
			(snap) => {
				onSnapshotItems(
					questionId,
					snap.docs.map((d) => d.data() as Statement),
				);
			},
			(err) => {
				logError(err, { operation: 'presentationFeed.listener', statementId: questionId });
			},
		);
		listeners.set(questionId, { unsubscribe, state });
	}

	function detach(questionId: string): void {
		listeners.get(questionId)?.unsubscribe();
		listeners.delete(questionId);
		current.delete(questionId);
		queue = queue.filter((q) => q.questionId !== questionId);
	}

	return {
		setQuestions(questions) {
			if (destroyed) return;
			for (const q of questions) titles.set(q.statementId, q.statement ?? '');
			const ids = questions.map((q) => q.statementId);
			const sig = questionSignature(ids);
			if (sig === signature) return;
			signature = sig;

			const { added, removed } = diffQuestionSet(new Set(listeners.keys()), ids);
			for (const id of removed) detach(id);
			for (const id of added) attach(id);
			onChange();
		},

		getWall() {
			const queued = new Set(queue.map((q) => q.optionId));
			const visible = [...current.entries()].map(([, items]) =>
				items.filter((i) => !queued.has(i.optionId)),
			);

			return mergeFeed(visible, FEED_CAP).map((item) => ({
				...item,
				questionTitle: titles.get(item.questionId) ?? '',
				isNew: enteredAnimated.has(item.optionId),
			}));
		},

		destroy() {
			destroyed = true;
			for (const l of listeners.values()) l.unsubscribe();
			listeners.clear();
			current.clear();
			queue = [];
			if (drainTimer !== null) window.clearTimeout(drainTimer);
			if (emphasisTimer !== null) window.clearTimeout(emphasisTimer);
			drainTimer = null;
			emphasisTimer = null;
		},
	};
}
