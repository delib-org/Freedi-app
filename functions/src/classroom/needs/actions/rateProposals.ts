import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import {
	DEFAULT_READ_SECONDS,
	EARLY_MS,
	MISSING_NOTHING,
	NEEDS_PART,
	NEEDS_REFUSAL,
	RATING_COMMENT_MAX_CHARS,
	flattenWhitespace,
	isRatingFace,
	rateBatchOf,
} from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassNeedsSetResponse,
	ClassProposalRatings,
	NeedsRefusal,
	RatingCard,
	StatementSubscription,
} from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import { subscriptionRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { isActiveStudent } from '../../studentName';
import { needsGameRef } from '../engine/gameRef';
import { partAt } from '../engine/partAt';
import type { TextGate } from '../ai/textGate';
import { blockedBy, checkBoth, defaultGate } from '../gate';
import { LANGUAGE_DEADLINE_MS } from '../language';
import type { LanguageCheck } from '../language';
import { handRatingSet } from '../rating/handOut';
import { roundOf, whyNotRating } from '../rating/rateState';
import { countsRef, ratingsRef } from '../rating/ratingStore';

/**
 * What a student does while the class rates (IA needs-consensus 6.2): asks for a set, gives a
 * proposal in hand a face, and says which need it misses. The server decides what is in a
 * hand; a phone never names a group or a text.
 */

const MS_PER_SECOND = 1000;

export interface RatingPress {
	mainId: string;
	uid: string;
	now: number;
}

async function gameOf(firestore: Firestore, mainId: string): Promise<ClassNeedsGame> {
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame | undefined;
	if (!game) throw new ClassroomError('not-found', 'Game not found');

	return game;
}

/** A set for a student of the lesson, also one who has no group yet. */
export async function askRatingSet(
	firestore: Firestore,
	{ mainId, uid, now }: RatingPress,
): Promise<ClassNeedsSetResponse> {
	const [game, subSnap] = await Promise.all([
		gameOf(firestore, mainId),
		subscriptionRef(firestore, mainId, uid).get(),
	]);
	const sub = subSnap.data() as StatementSubscription | undefined;
	if (!sub || !isActiveStudent(sub)) {
		throw new ClassroomError('permission-denied', 'Join the lesson first');
	}
	const refusal = whyNotRating(game);
	if (refusal) return { ok: false, reason: refusal };
	const given = await handRatingSet(firestore, {
		mainId,
		uid,
		tableId: sub.tableId ?? null,
		round: roundOf(game),
		batchSize: rateBatchOf(game.plan.rules),
		now,
	});

	return { ok: true, seq: game.seq, ...given };
}

/**
 * A first face counts only once the proposal could have been read: for the i-th face of a set,
 * i times the reading time since the set came (or since the part opened, when it came before).
 */
function isTooSoon(
	game: ClassNeedsGame,
	doc: ClassProposalRatings,
	card: RatingCard,
	now: number,
): boolean {
	const readMs = (game.plan.rules.readSeconds ?? DEFAULT_READ_SECONDS) * MS_PER_SECOND;
	const facesInSet = doc.cards.filter(({ set, key }) => set === card.set && key in doc.ratings);
	const since = Math.max(card.at, game.enteredAt ?? 0);

	return now - since < readMs * (facesInSet.length + 1) - EARLY_MS;
}

type CardChange = (
	doc: ClassProposalRatings,
	card: RatingCard,
) => { refusal: NeedsRefusal } | { update: Record<string, unknown>; isFirstFace?: boolean };

/** One change of the student's own doc, about a proposal they hold. Locks nothing else. */
async function changeOwn(
	firestore: Firestore,
	{ mainId, uid, now }: RatingPress,
	{ game, key }: { game: ClassNeedsGame; key: string },
	change: CardChange,
): Promise<ClassNeedsResponse> {
	const ref = ratingsRef(firestore, mainId, uid);

	return firestore.runTransaction(async (tx): Promise<ClassNeedsResponse> => {
		const doc = (await tx.get(ref)).data() as ClassProposalRatings | undefined;
		const card = doc?.cards.find((one) => one.key === key);
		if (!doc || !card) return { ok: false, reason: NEEDS_REFUSAL.notInHand };
		const decided = change({ ...doc, ratings: doc.ratings ?? {} }, card);
		if ('refusal' in decided) return { ok: false, reason: decided.refusal };
		tx.update(ref, { ...decided.update, updatedAt: now });
		if (decided.isFirstFace) {
			// A blind add: the counts are never read under a lock, so no phone waits for another.
			tx.set(
				countsRef(firestore, mainId),
				{ rated: { [key]: FieldValue.increment(1) } },
				{ merge: true },
			);
		}

		return { ok: true, seq: game.seq };
	});
}

/** A phone whose student went on elsewhere rates nothing more. */
async function refuseRetired(firestore: Firestore, { mainId, uid }: RatingPress): Promise<void> {
	const snap = await subscriptionRef(firestore, mainId, uid).get();
	const sub = snap.data() as StatementSubscription | undefined;
	if (typeof sub?.seatMovedAt === 'number') {
		throw new ClassroomError('permission-denied', 'Join the lesson first');
	}
}

function requireKey(key: unknown): string {
	// A key becomes a field name: nothing but what the server itself makes.
	if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(key)) {
		throw new ClassroomError('invalid-argument', 'key is required');
	}

	return key;
}

/** Saves a face, or changes it, for a proposal in the student's hand. */
export async function rateProposal(
	firestore: Firestore,
	press: RatingPress,
	rawKey: unknown,
	value: unknown,
): Promise<ClassNeedsResponse> {
	const key = requireKey(rawKey);
	await refuseRetired(firestore, press);
	if (!isRatingFace(value)) throw new ClassroomError('invalid-argument', 'value is not a face');
	const game = await gameOf(firestore, press.mainId);
	const refusal = whyNotRating(game);
	if (refusal) return { ok: false, reason: refusal };

	return changeOwn(firestore, press, { game, key }, (doc, card) => {
		const isFirstFace = !(key in doc.ratings);
		if (isFirstFace && isTooSoon(game, doc, card, press.now)) {
			return { refusal: NEEDS_REFUSAL.tooSoon };
		}

		return { update: { [`ratings.${key}`]: value }, isFirstFace };
	});
}

/** "Which need does this proposal miss?": one of the class's needs, or nothing. First part only. */
export async function markMissing(
	firestore: Firestore,
	press: RatingPress,
	rawKey: unknown,
	needId: unknown,
): Promise<ClassNeedsResponse> {
	const key = requireKey(rawKey);
	await refuseRetired(firestore, press);
	const game = await gameOf(firestore, press.mainId);
	const isKnown = needId === MISSING_NOTHING || game.needs.some((need) => need.needId === needId);
	if (typeof needId !== 'string' || !isKnown) {
		throw new ClassroomError('invalid-argument', 'needId is not a need of this class');
	}
	const refusal = whyNotRating(game);
	if (refusal) return { ok: false, reason: refusal };
	if (partAt(game).part.key !== NEEDS_PART.rate) return { ok: false, reason: NEEDS_REFUSAL.notNow };

	return changeOwn(firestore, press, { game, key }, (doc) =>
		key in doc.ratings
			? { update: { [`missing.${key}`]: needId } }
			: { refusal: NEEDS_REFUSAL.rateFirst },
	);
}

/**
 * "What would make it better?": one sentence for the group that wrote the proposal, which reads
 * it without a name while it improves. The AI keeps out jokes and bad language, and a sentence it
 * could not check is not taken: no grown-up reads it before the group does.
 */
export async function commentProposal(
	firestore: Firestore,
	press: RatingPress,
	{ key: rawKey, text: rawText }: { key: unknown; text: unknown },
	language: LanguageCheck = checkLanguage,
	gate: TextGate = defaultGate,
): Promise<ClassNeedsResponse> {
	const key = requireKey(rawKey);
	await refuseRetired(firestore, press);
	if (typeof rawText !== 'string') throw new ClassroomError('invalid-argument', 'text is required');
	const text = flattenWhitespace(rawText);
	if ([...text].length > RATING_COMMENT_MAX_CHARS) {
		return { ok: false, reason: NEEDS_REFUSAL.tooLong };
	}
	const whyNot = (game: ClassNeedsGame): NeedsRefusal | null =>
		whyNotRating(game) ?? (partAt(game).part.key === NEEDS_PART.rate ? null : NEEDS_REFUSAL.notNow);
	const game = await gameOf(firestore, press.mainId);
	const refusal = whyNot(game);
	if (refusal) return { ok: false, reason: refusal };
	if (text !== '') {
		const checked = await checkBoth(
			{ language, gate },
			{ kind: 'comment', question: game.question, text },
			LANGUAGE_DEADLINE_MS,
		);
		const blocked = blockedBy(checked);
		if (blocked) return blocked;
		if (checked.language === 'unchecked' || checked.gate.state === 'unchecked') {
			return { ok: false, reason: NEEDS_REFUSAL.checkFailed };
		}
		// The class may have moved on during the check.
		const late = whyNot(await gameOf(firestore, press.mainId));
		if (late) return { ok: false, reason: late };
	}

	return changeOwn(firestore, press, { game, key }, (doc) =>
		key in doc.ratings
			? { update: { [`comments.${key}`]: text === '' ? FieldValue.delete() : text } }
			: { refusal: NEEDS_REFUSAL.rateFirst },
	);
}
