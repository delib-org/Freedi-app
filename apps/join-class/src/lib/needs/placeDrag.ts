/**
 * Drags a proposal by its letter onto a need. Pointer events, so a finger and a mouse are the
 * same; near an edge the list scrolls by itself. A press without a move is a tap.
 */

const EDGE_PX = 90;
const EDGE_STEP_PX = 9;
const MOVE_PX = 6;

export interface PlaceDrag {
	/** What the finger carries. */
	letter: string;
	/** The need under the finger changed; null over none. */
	onOver: (needId: string | null) => void;
	onDrop: (needId: string) => void;
	onTap: () => void;
}

interface Point {
	x: number;
	y: number;
}

function ghostOf(letter: string): HTMLElement {
	const ghost = document.createElement('div');
	ghost.className = 'needs-ghost';
	ghost.setAttribute('aria-hidden', 'true');
	ghost.textContent = letter;
	document.body.append(ghost);

	return ghost;
}

const needAt = ({ x, y }: Point): string | null =>
	document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-need]')?.dataset.need ?? null;

function scrollAtEdge(list: Element | null, { y }: Point): void {
	if (!list) return;
	const { top, bottom } = list.getBoundingClientRect();
	if (y < top + EDGE_PX) list.scrollBy(0, -EDGE_STEP_PX);
	else if (y > bottom - EDGE_PX) list.scrollBy(0, EDGE_STEP_PX);
}

/** Follows one finger from its press on `grip` until it lifts. Returns the stop, for a screen that goes away. */
export function startPlaceDrag(
	event: PointerEvent,
	grip: HTMLElement,
	{ letter, onOver, onDrop, onTap }: PlaceDrag,
): () => void {
	const from: Point = { x: event.clientX, y: event.clientY };
	const list = grip.closest('.frame__content');
	const listening = new AbortController();
	let at = from;
	let ghost: HTMLElement | null = null;
	let over: string | null = null;
	let frame = 0;

	const follow = (): void => {
		if (!ghost) return;
		ghost.style.transform = `translate(${at.x}px, ${at.y}px)`;
		scrollAtEdge(list, at);
		const now = needAt(at);
		if (now !== over) {
			over = now;
			onOver(now);
		}
		frame = requestAnimationFrame(follow);
	};
	const stop = (): void => {
		listening.abort();
		cancelAnimationFrame(frame);
		ghost?.remove();
		ghost = null;
	};
	const listen = (type: string, act: (e: PointerEvent) => void): void =>
		grip.addEventListener(
			type,
			(e) => {
				if ((e as PointerEvent).pointerId === event.pointerId) act(e as PointerEvent);
			},
			{ signal: listening.signal },
		);

	event.preventDefault();
	grip.setPointerCapture(event.pointerId);
	listen('pointermove', (e) => {
		at = { x: e.clientX, y: e.clientY };
		if (ghost || Math.hypot(at.x - from.x, at.y - from.y) <= MOVE_PX) return;
		ghost = ghostOf(letter);
		follow();
	});
	listen('pointerup', () => {
		const dragged = ghost !== null;
		const target = dragged ? needAt(at) : null;
		stop();
		onOver(null);
		if (target) onDrop(target);
		else if (!dragged) onTap();
	});
	listen('pointercancel', () => {
		stop();
		onOver(null);
	});

	return stop;
}
