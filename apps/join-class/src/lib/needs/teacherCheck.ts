import {
	ENTRY_BY,
	NEEDS_PART,
	PROPOSAL_ENTRY,
	isReturned,
	returnKey,
	wasSentBack,
} from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsGame } from '@freedi/shared-types';
import { hasFailedWork, partAt } from './gameState';

/**
 * The teacher's check (IA needs-after-doron 2.4): no text reaches the class before she lets it.
 * The entry check only marks what she reads.
 */

export const teacherChecks = ({ plan }: Pick<ClassNeedsGame, 'plan'>): boolean =>
	plan.rules.teacherCheck === true;

/** The class waits for her: the check's own part, or a collecting that the server gave up on. */
export function isTeacherReading(game: ClassNeedsGame): boolean {
	const part = partAt(game)?.key;

	return (
		teacherChecks(game) &&
		(part === NEEDS_PART.teacherRead || (part === NEEDS_PART.gather && hasFailedWork(game)))
	);
}

/** In the order she should read them. */
export const CHECK_STATE = [
	'look',
	'unchecked',
	'notYet',
	'passed',
	'returned',
	'approved',
	'hidden',
] as const;

export type CheckState = (typeof CHECK_STATE)[number];

/** Where one sent text stands; null when the group sent nothing. */
export function checkStateOf(proposal: ClassGroupProposal): CheckState | null {
	const { sent, approved, entry, hiddenAt, uncheckedAt } = proposal;
	if (!sent) return null;
	if (hiddenAt !== undefined) return 'hidden';
	if (approved?.hash === sent.hash) return 'approved';
	// The words she sent back, sent again: only her approval of this very text lets them in.
	if (proposal.returnedKeys?.includes(returnKey(sent.body))) return 'returned';
	if (entry?.hash !== sent.hash) return 'unchecked';
	if (entry.state === PROPOSAL_ENTRY.returned) {
		return entry.by === ENTRY_BY.teacher ? 'returned' : 'notYet';
	}
	if (entry.state === PROPOSAL_ENTRY.look) return 'look';

	if (entry.state !== PROPOSAL_ENTRY.ok || uncheckedAt !== undefined) return 'unchecked';

	// A group she sent back once: the bar's press skips it, so she is told to read it.
	return wasSentBack(proposal) ? 'look' : 'passed';
}

/** Sent, and she has not decided on it. */
export const isUndecided = (state: CheckState | null): boolean =>
	state === 'look' || state === 'unchecked' || state === 'notYet' || state === 'passed';

/** Numbers only: what the bar may say in front of the class. */
export function checkCounts(proposals: readonly ClassGroupProposal[]): { n: number; k: number } {
	const states = proposals.map(checkStateOf).filter((state) => state !== null);

	return {
		n: states.filter((state) => state !== 'hidden').length,
		k: states.filter((state) => isUndecided(state) && state !== 'passed').length,
	};
}

/** Passed the check and not decided: what "approve" on the game screen lets through. */
export const passedCount = (proposals: readonly ClassGroupProposal[]): number =>
	proposals.filter((proposal) => checkStateOf(proposal) === 'passed').length;

/** Approved already, or approved by the bar's next press. */
export const enteringCount = (proposals: readonly ClassGroupProposal[]): number =>
	proposals.filter((proposal) => {
		const state = checkStateOf(proposal);

		return state === 'approved' || state === 'passed';
	}).length;

/** The group sent a new text, and the class still rates the one she let through before. */
export function newVersionWaits(
	proposal: ClassGroupProposal | null | undefined,
	game: Pick<ClassNeedsGame, 'plan'>,
): boolean {
	const { sent, approved, hiddenAt } = proposal ?? {};
	if (!teacherChecks(game) || !proposal || hiddenAt !== undefined || isReturned(proposal)) {
		return false;
	}

	return sent !== undefined && approved !== undefined && approved.hash !== sent.hash;
}
