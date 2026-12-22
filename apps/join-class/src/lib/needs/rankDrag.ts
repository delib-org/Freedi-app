/**
 * Drags one row of a short list up or down by its handle. Pointer events, so a finger and a
 * mouse are the same. The rows are only drawn elsewhere until the drop: a row that moves in the
 * page under a finger loses it on some phones.
 */

export interface RowDrag {
	/** Where the row was, 0-based. */
	from: number;
	/** Where it would land now. */
	to: number;
	/** How far the finger took it, in px. */
	dy: number;
	/** The room the dragged row takes, with the gap: how far the others step aside. */
	step: number;
}

export interface RowDragEvents {
	onMove: (drag: RowDrag) => void;
	/** Null when the drag was given up. */
	onEnd: (to: number | null) => void;
}

interface Box {
	top: number;
	height: number;
}

/** The place whose middle the dragged row passed. */
export function landingPlace(boxes: readonly Box[], from: number, dy: number): number {
	const middle = ({ top, height }: Box): number => top + height / 2;
	const at = middle(boxes[from]) + dy;

	return boxes.filter((box, i) => i !== from && middle(box) < at).length;
}

/** How far row `index` is drawn from its own place while another is dragged. */
export function offsetOf({ from, to, dy, step }: RowDrag, index: number): number {
	if (index === from) return dy;
	if (index > from && index <= to) return -step;

	return index < from && index >= to ? step : 0;
}

/** Follows one finger from its press on `grip` until it lifts. Returns the stop. */
export function startRowDrag(
	event: PointerEvent,
	grip: HTMLElement,
	rows: readonly HTMLElement[],
	from: number,
	{ onMove, onEnd }: RowDragEvents,
): () => void {
	const boxes = rows.map((row) => row.getBoundingClientRect());
	const gap = boxes.length > 1 ? boxes[1].top - boxes[0].top - boxes[0].height : 0;
	const step = boxes[from].height + gap;
	const listening = new AbortController();
	let to = from;
	const listen = (type: string, act: (e: PointerEvent) => void): void =>
		grip.addEventListener(
			type,
			(e) => {
				if ((e as PointerEvent).pointerId === event.pointerId) act(e as PointerEvent);
			},
			{ signal: listening.signal },
		);
	const end = (place: number | null): void => {
		listening.abort();
		onEnd(place);
	};

	event.preventDefault();
	grip.setPointerCapture(event.pointerId);
	listen('pointermove', ({ clientY }) => {
		const dy = clientY - event.clientY;
		to = landingPlace(boxes, from, dy);
		onMove({ from, to, dy, step });
	});
	listen('pointerup', () => end(to));
	listen('pointercancel', () => end(null));

	return () => listening.abort();
}
