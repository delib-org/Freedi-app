/**
 * Coming back from an estimate page (IA 7.2): the screen is as it was left, and
 * focus goes to the "why?" that was followed. The student's lesson stays mounted
 * under the page, so only the scroll offset and the link are remembered here; the
 * teacher's console is drawn again and scrolls to the proposal's block.
 */

/** The scrolling part of the student frame. */
const STUDENT_SCROLLER = '.frame__content';
export const ESTIMATE_LINK_ATTRIBUTE = 'data-estimate-link';

interface FollowedLink {
	proposalId: string;
	scrollTop: number | null;
}

let followed: FollowedLink | null = null;

function scroller(): HTMLElement | null {
	return document.querySelector<HTMLElement>(STUDENT_SCROLLER);
}

function linkOf(proposalId: string, root: ParentNode = document): HTMLElement | null {
	return (
		[...root.querySelectorAll<HTMLElement>(`[${ESTIMATE_LINK_ATTRIBUTE}]`)].find(
			(link) => link.getAttribute(ESTIMATE_LINK_ATTRIBUTE) === proposalId,
		) ?? null
	);
}

/** "Why?" was followed on this proposal's line. */
export function rememberEstimateLink(proposalId: string): void {
	followed = { proposalId, scrollTop: scroller()?.scrollTop ?? null };
}

/** The student's lesson is on screen again: same scroll offset, focus on the link. */
export function restoreStudentPlace(): void {
	const place = followed;
	followed = null;
	if (!place) return;
	const content = scroller();
	if (content && place.scrollTop !== null) content.scrollTop = place.scrollTop;
	linkOf(place.proposalId)?.focus({ preventScroll: true });
}

/**
 * The teacher's block of the proposal whose "why?" was followed was drawn again:
 * bring it into view and put focus back on its link. True when this was that block.
 */
export function restoreTeacherPlace(proposalId: string, block: HTMLElement): boolean {
	if (followed?.proposalId !== proposalId) return false;
	followed = null;
	block.scrollIntoView({ block: 'center' });
	linkOf(proposalId, block)?.focus({ preventScroll: true });

	return true;
}

/** Test-only: forget the remembered link. */
export function _resetEstimateReturn(): void {
	followed = null;
}
