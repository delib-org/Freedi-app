import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';

/**
 * A dialog opens with focus on its first field (IA / UX §7). The dialog
 * mechanics focus `initialFocusRef` a tick after mount, which would undo an
 * `autoFocus`; so the ref is pointed at the real field instead of a wrapper.
 * Put `containerRef` on an element around the fields.
 */
export function useFirstFieldFocus<Container extends HTMLElement = HTMLDivElement>(
	selector: string,
): {
	containerRef: RefObject<Container>;
	focusRef: RefObject<HTMLElement>;
} {
	const containerRef = useRef<Container>(null);
	const focusRef: MutableRefObject<HTMLElement | null> = useRef<HTMLElement | null>(null);

	useEffect(() => {
		focusRef.current = containerRef.current?.querySelector<HTMLElement>(selector) ?? null;
	}, [selector]);

	return { containerRef, focusRef };
}
