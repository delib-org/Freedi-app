import { PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';

/** The handle's height, so a dragged handle never leaves the screen. */
export const HANDLE_HEIGHT_PX = 56;
const DRAG_THRESHOLD_PX = 4;
/** A drag ends with a click; ignore clicks this soon after a drag. */
const CLICK_SUPPRESS_MS = 250;

interface DragState {
	pointerId: number;
	startClientY: number;
	startHandleTop: number;
	moved: boolean;
}

export function clampHandleY(y: number, viewportHeight: number = window.innerHeight): number {
	const maxY = Math.max(0, viewportHeight - HANDLE_HEIGHT_PX);

	return Math.max(0, Math.min(maxY, y));
}

function loadHandleY(storageKey: string): number | null {
	try {
		const raw = localStorage.getItem(storageKey);
		if (raw === null) return null;
		const value = Number(raw);

		return Number.isFinite(value) ? value : null;
	} catch {
		return null;
	}
}

function saveHandleY(storageKey: string, y: number): void {
	try {
		localStorage.setItem(storageKey, String(Math.round(y)));
	} catch {
		// Not saving the position only means the handle starts centred next time.
	}
}

export interface DraggableHandle {
	/** The dragged top in px, or null while the handle sits at its default place. */
	handleY: number | null;
	dragging: boolean;
	pointerHandlers: {
		onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
		onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
		onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
		onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
	};
	/** False for the click that ends a drag, which must not toggle the drawer. */
	isClickAllowed: () => boolean;
}

/**
 * A drawer handle the host can slide up and down the screen edge. The place is
 * remembered per drawer (`storageKey`), and kept on screen when the window
 * shrinks.
 */
export function useDraggableHandle(storageKey: string): DraggableHandle {
	const [handleY, setHandleY] = useState<number | null>(null);
	const [dragging, setDragging] = useState(false);
	const dragRef = useRef<DragState | null>(null);
	const lastDragEndRef = useRef(0);

	useEffect(() => {
		setHandleY(loadHandleY(storageKey));
	}, [storageKey]);

	useEffect(() => {
		const onResize = () => setHandleY((y) => (y === null ? y : clampHandleY(y)));
		window.addEventListener('resize', onResize);

		return () => window.removeEventListener('resize', onResize);
	}, []);

	function onPointerDown(e: ReactPointerEvent<HTMLElement>): void {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		dragRef.current = {
			pointerId: e.pointerId,
			startClientY: e.clientY,
			startHandleTop: e.currentTarget.getBoundingClientRect().top,
			moved: false,
		};
		e.currentTarget.setPointerCapture(e.pointerId);
	}

	function onPointerMove(e: ReactPointerEvent<HTMLElement>): void {
		const drag = dragRef.current;
		if (!drag || e.pointerId !== drag.pointerId) return;
		const dy = e.clientY - drag.startClientY;
		if (!drag.moved && Math.abs(dy) < DRAG_THRESHOLD_PX) return;
		drag.moved = true;
		setDragging(true);
		setHandleY(clampHandleY(drag.startHandleTop + dy));
	}

	function onPointerUp(e: ReactPointerEvent<HTMLElement>): void {
		const drag = dragRef.current;
		if (!drag || e.pointerId !== drag.pointerId) return;
		if (e.currentTarget.hasPointerCapture(e.pointerId)) {
			e.currentTarget.releasePointerCapture(e.pointerId);
		}
		dragRef.current = null;
		setDragging(false);
		if (!drag.moved) return;

		lastDragEndRef.current = Date.now();
		setHandleY((y) => {
			if (y !== null) saveHandleY(storageKey, y);

			return y;
		});
	}

	return {
		handleY,
		dragging,
		pointerHandlers: {
			onPointerDown,
			onPointerMove,
			onPointerUp,
			onPointerCancel: onPointerUp,
		},
		isClickAllowed: () => Date.now() - lastDragEndRef.current >= CLICK_SUPPRESS_MS,
	};
}
