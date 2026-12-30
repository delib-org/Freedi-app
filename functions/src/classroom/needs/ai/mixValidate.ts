import { array, object, safeParse, string } from 'valibot';
import { countWords, NEEDS_CLASS_NEED_MAX_CHARS } from '@freedi/shared-types';
import { comparableText } from './studentText';

/** Pure checks and repairs of the model's answer to "mix the needs". */

export const NEED_MAX_WORDS = 12;
const INFINITIVE_PREFIX = 'ל';
const NEGATED_INFINITIVE_PREFIX = 'לא ל';
const NEGATION = 'לא ';

/** The model groups sentences first and builds needs from whole groups. */
const MixOutputSchema = object({
	unassigned: array(object({ id: string() })),
	groups: array(object({ id: string(), ids: array(string()) })),
	needs: array(object({ text: string(), groups: array(string()) })),
});

/** One distinct sentence; `count` students wrote it. */
export interface MixItem {
	itemId: string;
	text: string;
	count: number;
}

export interface MixedNeed {
	text: string;
	sources: string[];
}

export interface MixRepairs {
	/** Sentences the model left out; they were moved to `unassigned`. */
	missing: string[];
	/** Sentences the model listed more than once; the first place was kept. */
	repeated: string[];
	/** How many ids the model made up. */
	unknownCount: number;
}

export interface MixMetrics {
	/** Share of needs worded as an infinitive ("לדעת…", "לא לפחד…"). */
	infinitiveShare: number;
	/** The largest need's share of all sentences that joined a need. */
	largestNeedShare: number;
	unassignedCount: number;
}

export type MixValidation =
	| {
			ok: true;
			needs: MixedNeed[];
			unassigned: string[];
			repairs: MixRepairs;
			metrics: MixMetrics;
	  }
	| { ok: false; errors: string[] };

export function validateMix(
	rawAnswer: string,
	items: readonly MixItem[],
	targetCount: number,
): MixValidation {
	const parsed = parseMixOutput(rawAnswer);
	if (!parsed) return { ok: false, errors: ['The answer is not JSON of the requested shape.'] };

	const { needs, unassigned, repairs } = repairSources(parsed, items);
	const errors = [
		...countErrors(needs.length, items.length - unassigned.length, targetCount),
		...sourceErrors(needs),
		...textErrors(needs),
	];
	if (errors.length > 0) return { ok: false, errors };

	return { ok: true, needs, unassigned, repairs, metrics: measureMix(needs, unassigned, items) };
}

interface MixOutput {
	needs: MixedNeed[];
	unassigned: string[];
}

function parseMixOutput(rawAnswer: string): MixOutput | null {
	let json: unknown;
	try {
		json = JSON.parse(rawAnswer);
	} catch {
		// The parser's message quotes the answer, which holds children's text.
		return null;
	}
	const result = safeParse(MixOutputSchema, json);

	if (!result.success) return null;

	const { groups, needs, unassigned } = result.output;
	const sentencesOf = new Map(groups.map((group) => [group.id, group.ids]));

	return {
		needs: needs.map((need) => ({
			text: need.text,
			sources: need.groups.flatMap((groupId) => sentencesOf.get(groupId) ?? []),
		})),
		unassigned: unassigned.map((entry) => entry.id),
	};
}

/** Every sentence ends in exactly one place, whatever the model wrote. */
function repairSources(
	output: MixOutput,
	items: readonly MixItem[],
): MixOutput & { repairs: MixRepairs } {
	const known = new Set(items.map((item) => item.itemId));
	const placed = new Set<string>();
	const repeated = new Set<string>();
	let unknownCount = 0;

	const keepFirstPlace = (ids: readonly string[]): string[] =>
		ids.filter((id) => {
			if (!known.has(id)) {
				unknownCount += 1;

				return false;
			}
			if (placed.has(id)) {
				repeated.add(id);

				return false;
			}
			placed.add(id);

			return true;
		});

	const needs = output.needs.map((need) => ({
		text: need.text.trim(),
		sources: keepFirstPlace(need.sources),
	}));
	const unassigned = keepFirstPlace(output.unassigned);
	const missing = items.map((item) => item.itemId).filter((id) => !placed.has(id));

	return {
		needs,
		unassigned: [...unassigned, ...missing],
		repairs: { missing, repeated: [...repeated], unknownCount },
	};
}

/** Up to this many sentences for each asked need, a class is small enough to have said fewer things. */
const SMALL_CLASS_SENTENCES = 2;
/** A small class still gets at least this share of the needs that were asked. */
const SMALL_CLASS_SHARE = 0.5;

/**
 * Exactly `targetCount` needs, unless fewer sentences than that are real needs: then one need per
 * real sentence, because a need nobody wrote may not be invented. In a small class two students
 * who ask for the same thing leave fewer different needs than asked, and that is right too.
 */
function countErrors(needsCount: number, assignedCount: number, targetCount: number): string[] {
	const expected = Math.min(targetCount, assignedCount);
	if (expected === 0) return ['No sentence was placed under a need.'];
	if (needsCount === expected) return [];
	const isSmallClass = assignedCount <= targetCount * SMALL_CLASS_SENTENCES;
	const fewest = Math.ceil(expected * SMALL_CLASS_SHARE);
	if (isSmallClass && needsCount < expected && needsCount >= fewest) return [];

	return [`There are ${needsCount} needs; exactly ${expected} are required.`];
}

function sourceErrors(needs: readonly MixedNeed[]): string[] {
	return needs.flatMap((need, index) =>
		need.sources.length === 0
			? [`Need ${index + 1} has no source sentence that is not already used by an earlier need.`]
			: [],
	);
}

function textErrors(needs: readonly MixedNeed[]): string[] {
	const seen = new Map<string, number>();

	return needs.flatMap((need, index) => {
		const position = index + 1;
		const comparable = comparableText(need.text);
		if (comparable === '') return [`Need ${position} has no text.`];

		const errors: string[] = [];
		if (need.text.length > NEEDS_CLASS_NEED_MAX_CHARS) {
			errors.push(`Need ${position} is longer than ${NEEDS_CLASS_NEED_MAX_CHARS} characters.`);
		}
		if (countWords(need.text) > NEED_MAX_WORDS) {
			errors.push(`Need ${position} is longer than ${NEED_MAX_WORDS} words.`);
		}
		const earlier = seen.get(comparable);
		if (earlier !== undefined) errors.push(`Needs ${earlier} and ${position} have the same text.`);
		else seen.set(comparable, position);

		return errors;
	});
}

function measureMix(
	needs: readonly MixedNeed[],
	unassigned: readonly string[],
	items: readonly MixItem[],
): MixMetrics {
	const countOf = new Map(items.map((item) => [item.itemId, item.count]));
	const sizes = needs.map((need) =>
		need.sources.reduce((total, id) => total + (countOf.get(id) ?? 0), 0),
	);
	const assigned = sizes.reduce((total, size) => total + size, 0);

	return {
		infinitiveShare: needs.filter((need) => isInfinitive(need.text)).length / needs.length,
		largestNeedShare: Math.max(...sizes) / assigned,
		unassignedCount: unassigned.length,
	};
}

function isInfinitive(text: string): boolean {
	return text.startsWith(NEGATION)
		? text.startsWith(NEGATED_INFINITIVE_PREFIX)
		: text.startsWith(INFINITIVE_PREFIX);
}
