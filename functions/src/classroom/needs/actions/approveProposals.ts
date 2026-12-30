import type { Firestore } from 'firebase-admin/firestore';
import {
	ENTRY_BY,
	MIN_PROPOSALS_TO_RATE,
	NEEDS_PART,
	NEEDS_REFUSAL,
	PROPOSAL_ENTRY,
	WORK_STATUS,
	isReturned,
	returnKey,
} from '@freedi/shared-types';
import type {
	ApproveProposalsChoice,
	ClassGroupProposal,
	ClassNeedsApproveResponse,
	ClassNeedsGame,
	ProposalToApprove,
} from '@freedi/shared-types';
import { requireId } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { needsGameRef } from '../engine/gameRef';
import { partAt } from '../engine/partAt';
import { advanced } from '../engine/position';
import { ALREADY, move } from '../engine/teacherMoves';
import { runOwedWork } from '../engine/work';
import { proposalRef, readProposals } from '../proposals/proposalStore';
import { awaitsBarPress, teacherEntry } from '../proposals/teacherCheck';
import { letTextsIn } from '../rating/handOut';
import { syncPool } from '../rating/pool';
import { roundOf, whyNotRating } from '../rating/rateState';
import { checkRefusal } from './checkGame';

/** More than a class has groups. */
const MAX_ITEMS = 100;

interface Press {
	mainId: string;
	now: number;
}

function itemsOf(items: unknown): ProposalToApprove[] {
	if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) {
		throw new ClassroomError('invalid-argument', 'items are required');
	}

	return items.map((item: Partial<ProposalToApprove> | null) => ({
		tableId: requireId(item?.tableId, 'tableId'),
		hash: requireId(item?.hash, 'hash'),
	}));
}

type Approval = 'approved' | 'already' | 'changed' | 'skipped';

/** Lets through the text she read, and no other. */
function approveOne(
	firestore: Firestore,
	{ mainId, now }: Press,
	{ tableId, hash }: ProposalToApprove,
	barPress: boolean,
): Promise<Approval> {
	const ref = proposalRef(firestore, tableId);

	return firestore.runTransaction(async (tx): Promise<Approval> => {
		const proposal = (await tx.get(ref)).data() as ClassGroupProposal | undefined;
		if (proposal?.mainId !== mainId || proposal.sent?.hash !== hash) return 'changed';
		if (proposal.approved?.hash === hash) return 'already';
		// The bar lets through only what still awaits it: it may have been hidden or sent back.
		if (barPress && !awaitsBarPress(proposal)) return 'skipped';
		const key = proposal.sent && returnKey(proposal.sent.body);
		const { returnedKeys = [] } = proposal;
		tx.update(ref, {
			approved: { hash, at: now, by: ENTRY_BY.teacher },
			...(key && returnedKeys.includes(key)
				? { returnedKeys: returnedKeys.filter((one) => one !== key) }
				: {}),
			// Her word beats the entry check's: the group no longer reads "not a proposal yet".
			...(isReturned(proposal) ? { entry: teacherEntry(hash, PROPOSAL_ENTRY.ok, now) } : {}),
		});

		return 'approved';
	});
}

/** The class waits for her: the check's own part, or a collecting that the server gave up on. */
function waitsForHer(game: ClassNeedsGame): boolean {
	if (partAt(game).step.type !== 'rate') return false;
	const { key } = partAt(game).part;

	return (
		key === NEEDS_PART.teacherRead ||
		(key === NEEDS_PART.gather && game.work?.status === WORK_STATUS.failed)
	);
}

/** Opens the rating, once: a second press finds the class already there. */
async function openRating(
	firestore: Firestore,
	game: ClassNeedsGame,
	{ mainId, now }: Press,
): Promise<ClassNeedsApproveResponse> {
	const { proposals } = await syncPool(firestore, game, now);
	if (proposals.filter(({ active }) => active).length < MIN_PROPOSALS_TO_RATE) {
		return { ok: false, reason: NEEDS_REFUSAL.tooFewProposals };
	}
	const moved = await move(firestore, mainId, now, (current) =>
		waitsForHer(current) ? { change: advanced(current, now) } : { refusal: ALREADY },
	);
	if (!moved.ok) {
		return { ok: false, reason: moved.reason === 'no-game' ? NEEDS_REFUSAL.notNow : moved.reason };
	}
	if (moved.entered) await runOwedWork(firestore, moved.game, { now: () => now });

	return { ok: true, seq: moved.game.seq, approved: 0, changed: [] };
}

/** The teacher lets proposals into the rating; `passed` also opens it (spec 2.4). */
export async function approveProposals(
	firestore: Firestore,
	press: Press,
	choice: ApproveProposalsChoice,
): Promise<ClassNeedsApproveResponse> {
	const { mainId, now } = press;
	const barPress = 'passed' in choice && choice.passed === true;
	const listed = barPress ? null : itemsOf((choice as { items?: unknown }).items);
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame | undefined;
	if (!game) throw new ClassroomError('not-found', 'Game not found');
	const refusal = checkRefusal(game, now);
	if (refusal) return { ok: false, reason: refusal };

	const items =
		listed ??
		(await readProposals(firestore, mainId))
			.filter(awaitsBarPress)
			.map(({ tableId, sent }) => ({ tableId, hash: sent?.hash ?? '' }));
	const done = await Promise.all(items.map((item) => approveOne(firestore, press, item, barPress)));
	const approved = done.filter((one) => one === 'approved').length;
	const changed = items.filter((_, i) => done[i] === 'changed').map(({ tableId }) => tableId);

	const latest = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame;
	if (barPress && waitsForHer(latest)) {
		const opened = await openRating(firestore, latest, press);

		return opened.ok ? { ...opened, approved, changed } : opened;
	}
	// While the class rates, what she let through is handed out at once. `already` too: the
	// hand-out of an earlier press may be what failed.
	if (!whyNotRating(latest)) {
		await letTextsIn(firestore, latest, { round: roundOf(latest), now });
	} else if (partAt(latest).step.type === 'rate') {
		// Outside a rating part the pool still learns it, before the group writes over it.
		await syncPool(firestore, latest, now);
	}

	return { ok: true, seq: latest.seq, approved, changed };
}
