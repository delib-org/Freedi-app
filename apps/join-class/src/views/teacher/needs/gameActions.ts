import { MIN_PROPOSALS_TO_RATE, NEEDS_REFUSAL } from '@freedi/shared-types';
import type {
	ClassNeedsApproveResponse,
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassNeedsTeacherRequest,
	ProposalToApprove,
} from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { classNeedsTeacher } from '@/lib/needs/api';
import { needsStore, whenClassMoves } from '@/lib/needs/gameListeners';
import { groupProposals } from '@/lib/needs/groupProposals';
import { enteringCount, isTeacherReading } from '@/lib/needs/teacherCheck';
import { primaryOf, refusalKey } from '@/lib/needs/teacherMoves';
import type { PrimaryMove } from '@/lib/needs/teacherMoves';
import { act, isBusy } from '../consoleState';

/** The teacher's presses on a needs game. A refusal stays on the bar until the next press or step. */

/** All moves share one key: a second press while the first is on its way does nothing. */
export const MOVE_KEY = 'needs:move';
const CLOCK_KEY = 'needs:clock';
const GROUPS_KEY = 'needs:groups';

let refusal: { seq: number; reason: string; text: string } | null = null;

/** "Too few" is over once enough texts may enter, also when she approved them on her phone. */
function isOutdated(game: ClassNeedsGame, reason: string): boolean {
	return (
		reason === NEEDS_REFUSAL.tooFewProposals &&
		isTeacherReading(game) &&
		enteringCount(groupProposals.all ?? []) >= MIN_PROPOSALS_TO_RATE
	);
}

const standing = (game: ClassNeedsGame): typeof refusal =>
	refusal && refusal.seq === game.seq && !isOutdated(game, refusal.reason) ? refusal : null;

/** Why the last move did not happen, while the class still stands where it stood. */
export function moveRefusal(game: ClassNeedsGame): string | null {
	return standing(game)?.text ?? null;
}

/** The refusal's reason, by the same rule as its words. */
export function moveRefusalReason(game: ClassNeedsGame): string | null {
	return standing(game)?.reason ?? null;
}

export const isMoving = (): boolean => isBusy(MOVE_KEY);
export const isChangingGroups = (): boolean => isBusy(GROUPS_KEY);
export const isPressingClock = (): boolean => isBusy(CLOCK_KEY);

/**
 * A move answers only when the server has done the work of the new step, which may take most of
 * a minute at the mix; the press is over as soon as the class is seen to move.
 */
async function answerOrMove(
	req: ClassNeedsTeacherRequest,
	seq: number,
): Promise<ClassNeedsResponse> {
	const moved = whenClassMoves(seq);

	return Promise.race([classNeedsTeacher(req), moved.promise]).finally(moved.stop);
}

/** One press on any of the teacher's buttons. */
export async function press(
	key: string,
	label: string,
	req: ClassNeedsTeacherRequest,
	onAllowed: (answer: ClassNeedsResponse) => void = () => undefined,
): Promise<boolean> {
	refusal = null;
	const seq = needsStore.game?.seq ?? 0;
	let allowed = false;
	const reached = await act(key, label, async () => {
		const answer = await (key === MOVE_KEY ? answerOrMove(req, seq) : classNeedsTeacher(req));
		allowed = answer.ok;
		if (answer.ok) return onAllowed(answer);
		const text = t(refusalKey(answer.reason, needsStore.game ?? undefined));
		refusal = { seq, reason: answer.reason, text };
	});

	return reached && allowed;
}

export function goToStep(game: ClassNeedsGame, stepIndex: number): Promise<boolean> {
	return press(MOVE_KEY, t('needs.peek.go'), {
		action: 'goTo',
		mainId: game.mainId,
		stepIndex,
		expectedSeq: game.seq,
	});
}

export function pressPrimary(
	game: ClassNeedsGame,
	move: Exclude<PrimaryMove, 'end'>,
): Promise<boolean> {
	const { mainId, seq: expectedSeq } = game;
	if (move === 'next') return goToStep(game, game.stepIndex + 1);
	if (move === 'start') return press(MOVE_KEY, t('needs.bar.start'), { action: 'start', mainId });

	const label = t(primaryOf(game).labelKey);
	// Approves what passed and opens the rating, safe to press twice.
	if (isTeacherReading(game)) {
		return press(MOVE_KEY, label, { action: 'approveProposals', mainId, passed: true });
	}

	return press(MOVE_KEY, label, { action: 'openPart', mainId, expectedSeq });
}

/** Opens the next place of the podium, on every screen of the class. */
export function revealPlace({ mainId, podium }: ClassNeedsGame): Promise<boolean> {
	const shown = (podium?.shown ?? 0) + 1;

	return press(GROUPS_KEY, t('needs.podium.title'), { action: 'revealPlace', mainId, shown });
}

/** New versions that passed the check, while the class rates. */
export function approvePassed(mainId: string): Promise<boolean> {
	return press(GROUPS_KEY, t('needs.check.approve'), {
		action: 'approveProposals',
		mainId,
		passed: true,
	});
}

/** The texts she read. `onChanged` gets the groups whose text changed meanwhile. */
export function approveTexts(
	mainId: string,
	items: ProposalToApprove[],
	onChanged: (tableIds: string[]) => void,
): Promise<boolean> {
	return press(
		GROUPS_KEY,
		t('needs.check.approve'),
		{ action: 'approveProposals', mainId, items },
		(answer) =>
			onChanged((answer as Partial<ClassNeedsApproveResponse & { ok: true }>).changed ?? []),
	);
}

/** Sends the text she read back to its group. */
export function returnText(mainId: string, { tableId, hash }: ProposalToApprove): Promise<boolean> {
	return press(GROUPS_KEY, t('needs.check.return'), {
		action: 'returnProposal',
		mainId,
		tableId,
		hash,
	});
}

const CLOCK_LABEL_KEY = {
	stopClock: 'needs.clock.stop',
	runClock: 'needs.clock.run',
	addMinute: 'needs.clock.add',
} as const;

export function pressClock(mainId: string, action: keyof typeof CLOCK_LABEL_KEY): Promise<boolean> {
	return press(CLOCK_KEY, t(CLOCK_LABEL_KEY[action]), { action, mainId });
}

/** Moves one student to another group, or seats one who has none. */
export function moveToGroup(mainId: string, uid: string, toTableId: string): Promise<boolean> {
	return press(GROUPS_KEY, t('needs.sheet.move'), {
		action: 'moveStudent',
		mainId,
		uid,
		toTableId,
	});
}

export function freePen(mainId: string, tableId: string): Promise<boolean> {
	return press(GROUPS_KEY, t('needs.sheet.free_pen'), { action: 'freePen', mainId, tableId });
}

/** Takes a proposal out of the comparison and the results, or brings it back. */
export function hideProposal(mainId: string, tableId: string, hidden: boolean): Promise<boolean> {
	return press(GROUPS_KEY, t(hideLabelKey(!hidden)), {
		action: 'hideProposal',
		mainId,
		tableId,
		hidden,
	});
}

/** Takes a student's question off the group's table; the group gets another. There is no way back. */
export function hideQuestion(
	mainId: string,
	tableId: string,
	questionId: string,
): Promise<boolean> {
	return press(GROUPS_KEY, t('needs.sheet.hide_question'), {
		action: 'hideQuestion',
		mainId,
		tableId,
		questionId,
	});
}

/** What the button beside a proposal does to it. */
export const hideLabelKey = (isHidden: boolean): string =>
	isHidden ? 'needs.sheet.show_proposal' : 'needs.sheet.hide_proposal';

/** New groups for the whole class. */
export function seatAgain(mainId: string): Promise<boolean> {
	return press(GROUPS_KEY, t('needs.more.seat_again'), { action: 'seatAgain', mainId });
}
