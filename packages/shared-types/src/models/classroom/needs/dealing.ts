import { shuffled } from './seating';
import type { Rng } from './seating';

/**
 * Needs game: dealing the comparison sets (architecture 5.6, brief D12).
 * Pure. Each student gets proposals that are not their group's, the least dealt first,
 * so appearances stay level. No proposal is ever dealt to its own group.
 */

/** Proposals a student judges, at most (brief D12). */
export const DEFAULT_DEALT_COUNT = 3;
/** Compare needs at least this many final proposals; below it the class goes to Results with no winner. */
export const MIN_PROPOSALS_TO_COMPARE = 2;

export interface DealStudent {
	uid: string;
	/** The group at this moment. null = no group (a student not yet seated). */
	tableId: string | null;
}

export interface DealProposal {
	/** Opaque key: a phone never learns which group wrote the proposal. */
	key: string;
	tableId: string;
}

export interface DealtSet {
	uid: string;
	/** 2 or 3 keys; the letter on screen is the index. */
	keys: string[];
}

export type DealResult =
	| { ok: true; dealt: number; sets: DealtSet[] }
	| { ok: false; reason: 'too-few' };

export interface DealOptions {
	dealtCount?: number;
	/** Appearances already given (a latecomer's deal passes the class's counts). */
	appearances?: Readonly<Record<string, number>>;
}

/**
 * `d = min(dealtCount, G - 1)` for G final proposals. G < 2: no deal. With exactly 2
 * groups each student compares the other group's proposal; with 3, the two others. Students go in a shuffled order and each
 * takes the d eligible proposals dealt least so far, ties broken by the rng.
 */
export function dealComparisons(
	students: readonly DealStudent[],
	finals: readonly DealProposal[],
	rng: Rng,
	options: DealOptions = {},
): DealResult {
	const groups = finals.length;
	if (groups < MIN_PROPOSALS_TO_COMPARE) return { ok: false, reason: 'too-few' };
	const dealt = Math.min(options.dealtCount ?? DEFAULT_DEALT_COUNT, groups - 1);
	const counts = new Map<string, number>(
		finals.map((f) => [f.key, options.appearances?.[f.key] ?? 0]),
	);
	const keysOf = new Map<string, string[]>();
	for (const student of shuffled(students, rng)) {
		const eligible = finals.filter(
			(f) => student.tableId === null || f.tableId !== student.tableId,
		);
		const picked = shuffled(eligible, rng)
			.sort((a, b) => (counts.get(a.key) ?? 0) - (counts.get(b.key) ?? 0))
			.slice(0, dealt)
			.map((f) => f.key);
		for (const key of picked) counts.set(key, (counts.get(key) ?? 0) + 1);
		keysOf.set(student.uid, picked);
	}

	return {
		ok: true,
		dealt,
		sets: students.map((s) => ({ uid: s.uid, keys: keysOf.get(s.uid) ?? [] })),
	};
}

export interface RowNeed {
	needId: string;
	points: number;
}

/**
 * The needs a student judges (brief P2): their own picks in order, filled up to
 * `picksCount` with the class's highest-point needs they did not pick. Unknown and
 * repeated ids are dropped. Ties in points go to the earlier need.
 */
export function comparisonRows(
	ranked: readonly string[],
	needs: readonly RowNeed[],
	picksCount: number,
): string[] {
	const known = new Set(needs.map((n) => n.needId));
	const rows: string[] = [];
	for (const id of ranked) {
		if (rows.length >= picksCount) break;
		if (known.has(id) && !rows.includes(id)) rows.push(id);
	}
	const byPoints = needs
		.map((need, index) => ({ need, index }))
		.sort((a, b) => b.need.points - a.need.points || a.index - b.index);
	for (const { need } of byPoints) {
		if (rows.length >= picksCount) break;
		if (!rows.includes(need.needId)) rows.push(need.needId);
	}

	return rows;
}
