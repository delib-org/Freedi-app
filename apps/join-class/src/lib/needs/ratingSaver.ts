import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type { ClassNeedsResponse, ClassNeedsStudentRequest } from '@freedi/shared-types';

/**
 * A student's faces and missing-need marks on their way to the server, which is the only one
 * that writes them. What was tapped shows at once and is sent one at a time; while the network is
 * gone it is tried again, and the face stays lit. A refusal takes the tap back.
 */

const RETRY_MS = 3_000;

type Press =
	| { kind: 'rate'; key: string; value: number }
	| { kind: 'mark'; key: string; needId: string };

export interface RatingSaver {
	/** key -> face, tapped here and not yet seen in the student's doc. */
	faces: Record<string, number>;
	/** key -> need id or "none", the same way. */
	missing: Record<string, string>;
	/** key -> until when (local ms) the server asked to wait: the proposal was not read yet. */
	held: Record<string, number>;
	/** The last try did not reach the server; it is tried again by itself. */
	retrying: boolean;
	rate: (key: string, value: number) => void;
	mark: (key: string, needId: string) => void;
	close: () => void;
}

export interface RatingSaverDeps {
	mainId: string;
	call: (req: ClassNeedsStudentRequest) => Promise<ClassNeedsResponse>;
	/** How long a refused "too soon" keeps the faces of that card asleep. */
	holdMs: number;
	onChange: () => void;
	/** A thrown error, for the report. */
	onError?: (error: unknown) => void;
}

export function createRatingSaver(deps: RatingSaverDeps): RatingSaver {
	const { mainId } = deps;
	const queue: Press[] = [];
	let sending = false;
	let closed = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const requestOf = (press: Press): ClassNeedsStudentRequest =>
		press.kind === 'rate'
			? { action: 'rate', mainId, key: press.key, value: press.value }
			: { action: 'markMissing', mainId, key: press.key, needId: press.needId };

	/** A newer tap on the same card replaces the one that waits. */
	function enqueue(press: Press): void {
		const at = queue.findIndex((one) => one.kind === press.kind && one.key === press.key);
		if (at >= 0 && !(sending && at === 0)) queue.splice(at, 1);
		queue.push(press);
		void send();
	}

	function takeBack(press: Press, reason: string): void {
		const isLatest = !queue.some((one) => one.kind === press.kind && one.key === press.key);
		if (!isLatest) return;
		if (press.kind === 'mark') {
			delete saver.missing[press.key];

			return;
		}
		delete saver.faces[press.key];
		if (reason === NEEDS_REFUSAL.tooSoon) saver.held[press.key] = Date.now() + deps.holdMs;
	}

	async function send(): Promise<void> {
		clearTimeout(timer);
		if (sending || closed || queue.length === 0) return;
		sending = true;
		const press = queue[0];
		try {
			const answer = await deps.call(requestOf(press));
			queue.shift();
			saver.retrying = false;
			if (!answer.ok) takeBack(press, answer.reason);
		} catch (error) {
			if (!saver.retrying) deps.onError?.(error);
			saver.retrying = true;
			timer = setTimeout(() => void send(), RETRY_MS);
		}
		sending = false;
		if (closed) return;
		deps.onChange();
		if (!saver.retrying) void send();
	}

	const saver: RatingSaver = {
		faces: {},
		missing: {},
		held: {},
		retrying: false,
		rate(key, value) {
			saver.faces[key] = value;
			enqueue({ kind: 'rate', key, value });
		},
		mark(key, needId) {
			saver.missing[key] = needId;
			enqueue({ kind: 'mark', key, needId });
		},
		close() {
			closed = true;
			clearTimeout(timer);
		},
	};

	return saver;
}
