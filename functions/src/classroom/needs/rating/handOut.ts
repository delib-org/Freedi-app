import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { MIN_PROPOSALS_TO_RATE, handOutClass, handOutSet, rateBatchOf } from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassProposalRatings,
	ClassRatingCounts,
	RatingCard,
	RatingPoolEntry,
	Rng,
} from '@freedi/shared-types';
import { tablesOf } from '../seats/seatStore';
import { syncPool } from './pool';
import {
	activeOf,
	countsRef,
	noRatings,
	ratedCounts,
	ratingsRef,
	readCounts,
	readPool,
	readRatings,
	seatsOf,
} from './ratingStore';

/**
 * Who rates what (IA needs-consensus 6.2). When a rating part opens the server hands every
 * seated student a set in one go, so the proposals get about the same number of ratings; after
 * that a phone asks for more. Handing out a set on request reads one counts doc, never the
 * other students' docs, and locks only the student's own doc: thirty phones asking at once do
 * not wait for each other.
 */

const cardOf = (
	{ key, body, improved }: RatingPoolEntry,
	stamp: Pick<RatingCard, 'round' | 'set' | 'at'>,
): RatingCard => ({ key, body, ...stamp, ...(improved ? { improved: true } : {}) });

const lastSetOf = (cards: readonly RatingCard[]): number =>
	cards.reduce((last, { set }) => Math.max(last, set), 0);

const isRated = ({ ratings = {} }: ClassProposalRatings, { key }: RatingCard): boolean =>
	key in ratings;

/** What a student may no longer be handed: what they hold, and what they gave a face. */
const seenBy = (doc: ClassProposalRatings, cards: readonly RatingCard[]): Set<string> =>
	new Set([...cards.map(({ key }) => key), ...Object.keys(doc.ratings ?? {})]);

/**
 * The cards a student keeps when the pool changed: those still in play that are not of their
 * own group now, and again those they rated before the teacher hid and showed a proposal.
 */
export function keptCards(
	doc: ClassProposalRatings,
	active: readonly RatingPoolEntry[],
	tableId: string | undefined,
	stamp: Pick<RatingCard, 'round' | 'at'>,
): RatingCard[] {
	const others = active.filter((entry) => entry.tableId !== tableId);
	const inPlay = new Set(others.map(({ key }) => key));
	const kept = doc.cards.filter(({ key }) => inPlay.has(key));
	const held = new Set(kept.map(({ key }) => key));
	const back = others
		.filter(({ key }) => !held.has(key) && key in (doc.ratings ?? {}))
		.map((entry) => cardOf(entry, { ...stamp, set: Math.max(1, lastSetOf(doc.cards)) }));

	return [...kept, ...back];
}

export interface ClassDeal {
	game: ClassNeedsGame;
	/** 1: the first rating part; 2: rating again. */
	round: number;
	now: number;
	rng?: Rng;
}

/**
 * Hands every seated student a set of this round: what they still hold without a face, filled
 * up with the least rated proposals they have not seen. Rebuilds the counts from the students'
 * docs. False when too few proposals are in play to rate.
 */
export async function dealRatingSets(
	firestore: Firestore,
	{ game, round, now, rng = Math.random }: ClassDeal,
): Promise<boolean> {
	const { mainId } = game;
	const active = activeOf(await syncPool(firestore, game, now));
	if (active.length < MIN_PROPOSALS_TO_RATE) return false;
	const [docs, tables] = await Promise.all([
		readRatings(firestore, mainId),
		tablesOf(firestore, mainId),
	]);
	const docOf = new Map(docs.map((doc) => [doc.uid, doc]));
	const batchSize = rateBatchOf(game.plan.rules);
	const hands = [...seatsOf(tables)].map(([uid, tableId]) => {
		const doc = docOf.get(uid) ?? noRatings(mainId, uid, now);
		const kept = keptCards(doc, active, tableId, { round, at: now });
		const open = kept.filter((card) => !isRated(doc, card));

		return { uid, tableId, doc, kept, open, isNew: !docOf.has(uid) };
	});
	const rated = ratedCounts(docs);
	const load = { ...rated };
	for (const { open } of hands) for (const { key } of open) load[key] = (load[key] ?? 0) + 1;
	const dealt = handOutClass(
		hands.map(({ uid, tableId, doc, kept, open }) => ({
			uid,
			tableId,
			seen: seenBy(doc, kept),
			count: Math.max(0, batchSize - open.length),
		})),
		active,
		load,
		rng,
	);
	const entryOf = new Map(active.map((entry) => [entry.key, entry]));
	const write = firestore.batch();
	for (const { uid, doc, kept, open, isNew } of hands) {
		const set = lastSetOf(doc.cards) + 1;
		const stamp = { round, set, at: now };
		const hand = dealt.sets.get(uid);
		const added = (hand?.keys ?? []).flatMap((key) => {
			const entry = entryOf.get(key);

			return entry ? [cardOf(entry, stamp)] : [];
		});
		// What is still without a face opens this round's first set, with what is new.
		const cards = [
			...kept.filter((card) => isRated(doc, card)),
			...open.map((card) => ({ ...card, ...stamp })),
			...added,
		];
		const change = { cards, left: hand?.left ?? 0, updatedAt: now };
		// Never the faces: a student may be giving one at this very moment.
		if (isNew) write.create(ratingsRef(firestore, mainId, uid), { ...doc, ...change });
		else write.update(ratingsRef(firestore, mainId, uid), change);
	}
	const counts: ClassRatingCounts = { load: dealt.load, rated };
	write.set(countsRef(firestore, mainId), counts);
	await write.commit();

	return true;
}

export interface SetAsked {
	mainId: string;
	uid: string;
	/** The student's group at this moment; null = none. */
	tableId: string | null;
	round: number;
	batchSize: number;
	now: number;
	rng?: Rng;
}

export interface SetGiven {
	dealt: number;
	left: number;
}

/**
 * A set for one student who asks: the first, or more once every proposal in hand has a face.
 * Asking while one is still without a face changes nothing, so nobody skips a proposal.
 */
export async function handRatingSet(firestore: Firestore, asked: SetAsked): Promise<SetGiven> {
	const { mainId, uid, tableId, round, batchSize, now, rng = Math.random } = asked;
	const [pool, counts] = await Promise.all([
		readPool(firestore, mainId),
		readCounts(firestore, mainId),
	]);
	const active = activeOf(pool);
	const ref = ratingsRef(firestore, mainId, uid);

	return firestore.runTransaction(async (tx) => {
		const stored = (await tx.get(ref)).data() as ClassProposalRatings | undefined;
		const doc = stored ?? noRatings(mainId, uid, now);
		if (doc.cards.some((card) => !isRated(doc, card))) return { dealt: 0, left: doc.left };
		const { keys, left } = handOutSet(
			{
				proposals: active,
				tableId,
				seen: seenBy(doc, doc.cards),
				load: counts.load,
				count: batchSize,
			},
			rng,
		);
		const stamp = { round, set: lastSetOf(doc.cards) + 1, at: now };
		const added = active.filter(({ key }) => keys.includes(key)).map((one) => cardOf(one, stamp));
		tx.set(ref, { ...doc, cards: [...doc.cards, ...added], left, updatedAt: now });
		if (added.length > 0) {
			// A blind add: the counts are never read under a lock, so no phone waits for another.
			tx.set(
				countsRef(firestore, mainId),
				{ load: Object.fromEntries(keys.map((key) => [key, FieldValue.increment(1)])) },
				{ merge: true },
			);
		}

		return { dealt: added.length, left };
	});
}

/** One student's hand after the pool or their seat changed; null when nothing changes in it. */
function refreshedHand(
	doc: ClassProposalRatings,
	active: readonly RatingPoolEntry[],
	tableId: string | undefined,
	stamp: Pick<RatingCard, 'round' | 'at'>,
): Pick<ClassProposalRatings, 'cards' | 'left'> | null {
	const cards = keptCards(doc, active, tableId, stamp);
	// How many they may still ask for: without it a proposal that came back is never offered.
	const left = active.filter(
		(entry) => entry.tableId !== tableId && !seenBy(doc, cards).has(entry.key),
	).length;
	const isSame =
		left === doc.left &&
		cards.length === doc.cards.length &&
		cards.every((card, i) => card === doc.cards[i]);

	return isSame ? null : { cards, left };
}

/**
 * After the teacher hid a proposal or put one back, or a student changed groups: every hand
 * holds what is in play and not its own group's, and nothing else. A proposal that came back is
 * counted again by who holds it now, so the next sets start with it. `onlyUid`: one student.
 */
export async function refreshHands(
	firestore: Firestore,
	game: ClassNeedsGame,
	{ round, now, onlyUid }: { round: number; now: number; onlyUid?: string },
): Promise<void> {
	const { mainId } = game;
	const [pool, docs, tables] = await Promise.all([
		syncPool(firestore, game, now),
		readRatings(firestore, mainId),
		tablesOf(firestore, mainId),
	]);
	const active = activeOf(pool);
	const seats = seatsOf(tables);
	const hands = await Promise.all(
		docs
			.filter(({ uid }) => !onlyUid || uid === onlyUid)
			.map(({ uid }) => {
				const ref = ratingsRef(firestore, mainId, uid);

				// Read again under a lock: the student may be asking for a set at this moment.
				return firestore.runTransaction(async (tx) => {
					const doc = (await tx.get(ref)).data() as ClassProposalRatings | undefined;
					if (!doc) return [];
					const change = refreshedHand(doc, active, seats.get(uid), { round, at: now });
					if (change) tx.update(ref, { ...change, updatedAt: now });

					return change?.cards ?? doc.cards;
				});
			}),
	);
	if (onlyUid) return;
	const load = Object.fromEntries(
		active.map(({ key }) => [
			key,
			hands.filter((cards) => cards.some((card) => card.key === key)).length,
		]),
	);
	await countsRef(firestore, mainId).set({ load }, { merge: true });
}
