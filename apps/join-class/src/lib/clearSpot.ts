/**
 * Whether a 44 px edge tab (accessibility, feedback) would cover something at a
 * given height. Reads the live page, so both tabs judge a spot the same way.
 */

/** Heights inside the tab that are probed for something beneath it. */
const PROBES_PX = [4, 22, 40];
const PRESSABLE =
	'a[href], button, input, select, textarea, summary, label, [role="button"], [role="tab"], [role="radio"], [role="switch"], [tabindex]:not([tabindex="-1"])';

export interface Spot {
	/** The middle of the tab. */
	x: number;
	top: number;
	/** The tab itself: never counts as something it covers. */
	own: Element;
	/** False to accept a spot over plain text and refuse only pressable things. */
	avoidText?: boolean;
}

/** True when a line of the element's own text is drawn at this point (not just its empty padding). */
function hasTextAt(el: Element, x: number, y: number): boolean {
	try {
		for (const node of Array.from(el.childNodes)) {
			if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
			const range = document.createRange();
			range.selectNodeContents(node);
			const hit = Array.from(range.getClientRects()).some(
				(r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom,
			);
			if (hit) return true;
		}
	} catch {
		// no layout (a test DOM): nothing can be said to be under the tab
	}

	return false;
}

export function isSpotTaken({ x, top, own, avoidText = true }: Spot): boolean {
	return PROBES_PX.some((offset) =>
		document
			.elementsFromPoint(x, top + offset)
			.some(
				(el) =>
					!own.contains(el) &&
					(el.closest(PRESSABLE) !== null || (avoidText && hasTextAt(el, x, top + offset))),
			),
	);
}
