import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import {
	MIN_PROPOSALS_TO_COMPARE,
	comparisonRows,
	dealComparisons,
	getRandomUID,
} from '@freedi/shared-types';
import type {
	ClassComparison,
	ClassNeedsFinals,
	ClassNeedsGame,
	ClassTable,
	FinalProposal,
	Rng,
} from '@freedi/shared-types';
import { needsGameRef } from '../engine/gameRef';
import { partAt } from '../engine/partAt';
import { cleanRanked, picksOf, readChoices } from '../pick/needChoices';
import { isInPlay, readProposals } from '../proposals/proposalStore';
import type { SentGroupProposal } from '../proposals/proposalStore';
import { tablesOf } from '../seats/seatStore';
import { comparisonRef, finalsRef, readComparisons, readFinals } from './dealStore';

/**
 * Who compares what (architecture 5.6). A student gets proposals of other groups under opaque
 * keys, and the needs they judge. While the proposals stay as they were dealt, coming back to
 * the comparison keeps what the students placed; a new version deals everything anew.
 */

interface SeatedStudent {
	uid: string;
	tableId: string;
}

const seatedAt = (tables: readonly ClassTable[]): SeatedStudent[] =>
	tables.flatMap(({ tableId, memberUids }) => memberUids.map((uid) => ({ uid, tableId })));

/** None of the proposals in play was sent anew since the deal, and the needs are the same. */
export function isDealCurrent(
	finals: ClassNeedsFinals | null,
	needsVersion: number,
	inPlay: readonly SentGroupProposal[],
): finals is ClassNeedsFinals {
	if (finals?.needsVersion !== needsVersion) return false;
	const versionOf = new Map(finals.proposals.map(({ tableId, version }) => [tableId, version]));

	return inPlay.every(
		({ tableId, sent }) => (versionOf.get(tableId) ?? sent.version) === sent.version,
	);
}

/** Every proposal in play was dealt: one that came back from hiding was not. */
const dealsAll = (finals: ClassNeedsFinals, inPlay: readonly SentGroupProposal[]): boolean =>
	inPlay.every(({ tableId }) => finals.proposals.some((final) => final.tableId === tableId));

const visible = (
	{ proposals }: ClassNeedsFinals,
	inPlay: readonly SentGroupProposal[],
): FinalProposal[] =>
	proposals.filter((final) => inPlay.some(({ tableId }) => tableId === final.tableId));

function appearancesOf(comparisons: readonly ClassComparison[]): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const { dealt } of comparisons) {
		for (const { key } of dealt) counts[key] = (counts[key] ?? 0) + 1;
	}

	return counts;
}

/** The needs each student judges: their own picks first, then what matters most to the class. */
async function rowsFor(
	firestore: Firestore,
	game: ClassNeedsGame,
): Promise<(uid: string) => string[]> {
	const choices = await readChoices(firestore, game.mainId);
	const rankedOf = new Map(
		choices
			.filter(({ needsVersion }) => needsVersion === game.needsVersion)
			.map(({ uid, ranked }) => [uid, cleanRanked(game, ranked)]),
	);
	const needs = game.needs.map(({ needId, points = 0 }) => ({ needId, points }));

	return (uid) => comparisonRows(rankedOf.get(uid) ?? [], needs, picksOf(game));
}

/** The set as it was, with the needs the student judges now: a need they dropped loses its placement. */
function withRows(set: ClassComparison, rows: string[]): ClassComparison {
	if (!set.placements) return { ...set, rows };
	const placements = Object.fromEntries(
		Object.entries(set.placements).filter(([needId]) => rows.includes(needId)),
	);
	const next: ClassComparison = { ...set, rows, placements };
	if (rows.some((needId) => !(needId in placements))) delete next.doneAt;

	return next;
}

/**
 * The set without one proposal, and without what was placed of it. Another one takes its place,
 * and its letter, while there is one the student has not seen. `counts` follows along.
 */
function withoutProposal(
	set: ClassComparison,
	goneKey: string,
	left: readonly FinalProposal[],
	counts: Record<string, number>,
): ClassComparison {
	const [instead] = left
		.filter(
			({ key, tableId }) =>
				tableId !== set.tableIdAtDeal && !set.dealt.some((one) => one.key === key),
		)
		.sort((a, b) => (counts[a.key] ?? 0) - (counts[b.key] ?? 0));
	if (instead) counts[instead.key] = (counts[instead.key] ?? 0) + 1;
	const next: ClassComparison = {
		...set,
		dealt: set.dealt.flatMap((one) => {
			if (one.key !== goneKey) return [one];

			return instead ? [{ key: instead.key, body: instead.body }] : [];
		}),
	};
	const placed = Object.entries(set.placements ?? {});
	const stays = placed.filter(([, key]) => key !== goneKey);
	if (stays.length < placed.length) {
		next.placements = Object.fromEntries(stays);
		delete next.doneAt;
	}

	return next;
}

/** The set of a student who sits elsewhere since the deal: nobody judges their own group. */
function withSeat(
	set: ClassComparison,
	tableId: string | undefined,
	proposals: readonly FinalProposal[],
	counts: Record<string, number>,
): ClassComparison {
	if (!tableId || tableId === set.tableIdAtDeal) return set;
	const moved = { ...set, tableIdAtDeal: tableId };
	const own = proposals.find((final) => final.tableId === tableId);
	if (!own || !set.dealt.some(({ key }) => key === own.key)) return moved;

	return withoutProposal(moved, own.key, proposals, counts);
}

interface Deal {
	game: ClassNeedsGame;
	proposals: FinalProposal[];
	students: SeatedStudent[];
	/** The sets that stay. */
	kept: ClassComparison[];
	now: number;
	rng: Rng;
}

/** New sets for the students who have none. */
function newSets(
	{ game, proposals, students, kept, now, rng }: Deal,
	rowsOf: (uid: string) => string[],
): ClassComparison[] {
	const has = new Set(kept.map(({ uid }) => uid));
	const waiting = students.filter(({ uid }) => !has.has(uid));
	const deal = dealComparisons(waiting, proposals, rng, {
		dealtCount: game.plan.rules.dealtCount,
		appearances: appearancesOf(kept),
	});
	if (!deal.ok) return [];
	const bodyOf = new Map(proposals.map(({ key, body }) => [key, body]));

	return deal.sets.map(({ uid, keys }) => ({
		mainId: game.mainId,
		uid,
		tableIdAtDeal: waiting.find((student) => student.uid === uid)?.tableId ?? '',
		rows: rowsOf(uid),
		dealt: keys.flatMap((key) => {
			const body = bodyOf.get(key);

			return body ? [{ key, body }] : [];
		}),
		needsVersion: game.needsVersion,
		dealtAt: now,
	}));
}

/** Deals the class its sets. False when there are too few proposals to compare. */
export async function dealClassSets(
	firestore: Firestore,
	game: ClassNeedsGame,
	now: number,
	rng: Rng = Math.random,
): Promise<boolean> {
	const { mainId, needsVersion } = game;
	const [all, stored, comparisons, tables, rowsOf] = await Promise.all([
		readProposals(firestore, mainId),
		readFinals(firestore, mainId),
		readComparisons(firestore, mainId),
		tablesOf(firestore, mainId),
		rowsFor(firestore, game),
	]);
	const inPlay = all.filter(isInPlay);
	if (inPlay.length < MIN_PROPOSALS_TO_COMPARE) return false;

	const goesOn = isDealCurrent(stored, needsVersion, inPlay) && dealsAll(stored, inPlay);
	const finals: ClassNeedsFinals = goesOn
		? stored
		: {
				needsVersion,
				dealtAt: now,
				proposals: inPlay.map(({ tableId, sent: { version, body } }) => ({
					key: getRandomUID(),
					tableId,
					version,
					body,
				})),
			};
	const proposals = visible(finals, inPlay);
	const students = seatedAt(tables);
	const tableOf = new Map(students.map(({ uid, tableId }) => [uid, tableId]));
	const counts = appearancesOf(comparisons);
	const kept = goesOn
		? comparisons.map((set) =>
				withRows(withSeat(set, tableOf.get(set.uid), proposals, counts), rowsOf(set.uid)),
			)
		: [];
	const sets = [...kept, ...newSets({ game, proposals, students, kept, now, rng }, rowsOf)];

	// One write: a deal is there as a whole, or is dealt again by the next run.
	const batch = firestore.batch();
	batch.set(finalsRef(firestore, mainId), finals);
	for (const set of sets) batch.set(comparisonRef(firestore, mainId, set.uid), set);
	await batch.commit();
	await withdrawHiddenMeanwhile(firestore, game, inPlay);

	return true;
}

/** The teacher may hide a proposal while it is being dealt; her press found no deal to take it from. */
async function withdrawHiddenMeanwhile(
	firestore: Firestore,
	game: ClassNeedsGame,
	dealt: readonly SentGroupProposal[],
): Promise<void> {
	const now = (await readProposals(firestore, game.mainId)).filter(isInPlay);
	for (const { tableId } of dealt) {
		if (now.some((one) => one.tableId === tableId)) continue;
		await withdrawFromDeal(firestore, game, tableId);
	}
}

/**
 * A student who got a group while the class compares gets a set too; one who changed groups
 * keeps theirs, without the proposal of the group they came to.
 */
export async function dealToNewcomer(
	firestore: Firestore,
	mainId: string,
	uid: string,
	now: number,
	rng: Rng = Math.random,
): Promise<void> {
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame | undefined;
	if (!game || partAt(game).step.type !== 'compare') return;
	const { needsVersion } = game;
	const [all, stored, kept, tables, rowsOf] = await Promise.all([
		readProposals(firestore, mainId),
		readFinals(firestore, mainId),
		readComparisons(firestore, mainId),
		tablesOf(firestore, mainId),
		rowsFor(firestore, game),
	]);
	const inPlay = all.filter(isInPlay);
	// The class's own deal is on its way, and will find this student seated.
	if (!isDealCurrent(stored, needsVersion, inPlay)) return;
	const students = seatedAt(tables).filter((student) => student.uid === uid);
	const proposals = visible(stored, inPlay);
	const mine = kept.find((set) => set.uid === uid);
	if (mine) {
		const next = withSeat(mine, students[0]?.tableId, proposals, appearancesOf(kept));
		if (next !== mine) await changeSet(firestore, mine, next);

		return;
	}
	for (const set of newSets({ game, proposals, students, kept, now, rng }, rowsOf)) {
		await createSet(firestore, set);
	}
}

/** A second press, or the class's own deal, may have been first: then its set stands. */
async function createSet(firestore: Firestore, set: ClassComparison): Promise<void> {
	const ref = comparisonRef(firestore, set.mainId, set.uid);
	await firestore.runTransaction(async (tx) => {
		if (!(await tx.get(ref)).exists) tx.set(ref, set);
	});
}

/** Only what left is taken out: the student may be placing another one at this moment. */
function changeOf(set: ClassComparison, next: ClassComparison): Record<string, unknown> {
	const dropped = Object.keys(set.placements ?? {}).filter(
		(needId) => !(needId in (next.placements ?? {})),
	);

	return {
		dealt: next.dealt,
		tableIdAtDeal: next.tableIdAtDeal,
		...Object.fromEntries(dropped.map((needId) => [`placements.${needId}`, FieldValue.delete()])),
		...(dropped.length > 0 ? { doneAt: FieldValue.delete() } : {}),
	};
}

const changeSet = async (
	firestore: Firestore,
	set: ClassComparison,
	next: ClassComparison,
): Promise<void> =>
	void (await comparisonRef(firestore, set.mainId, set.uid).update(changeOf(set, next)));

/** A proposal the teacher hid leaves the sets it was dealt in, and with it what was placed. */
export async function withdrawFromDeal(
	firestore: Firestore,
	{ mainId }: ClassNeedsGame,
	tableId: string,
): Promise<void> {
	const [all, stored, comparisons] = await Promise.all([
		readProposals(firestore, mainId),
		readFinals(firestore, mainId),
		readComparisons(firestore, mainId),
	]);
	const gone = stored?.proposals.find((final) => final.tableId === tableId);
	if (!stored || !gone) return;
	const left = visible(stored, all.filter(isInPlay));
	const counts = appearancesOf(comparisons);
	const batch = firestore.batch();
	for (const set of comparisons) {
		if (!set.dealt.some(({ key }) => key === gone.key)) continue;
		const next = withoutProposal(set, gone.key, left, counts);
		batch.update(comparisonRef(firestore, mainId, set.uid), changeOf(set, next));
	}
	await batch.commit();
}
