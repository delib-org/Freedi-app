import {
	LEGACY_DEFAULT_SECONDS,
	GROUPS_BY,
	MAX_PROPOSAL_WORDS,
	MIN_GOAL_SHARE,
	MIN_PROPOSAL_WORDS,
	NEEDS_DEFAULT_RULES,
	NEEDS_DEFAULT_SECONDS,
	NEEDS_STEP_KEY,
	defaultNeedsSteps,
	needsRulesOf,
	questionRoundsOf,
} from '@freedi/shared-types';
import type { ClassGameSnapshot, GroupsBy, QuestionsPlace } from '@freedi/shared-types';
import { plannedClassSize } from './classSize';
import { assertTextCap, cleaned } from './gameSnapshotEdit';

/**
 * Edits of a needs game's snapshot, as pure functions like `gameSnapshotEdit`: each takes a
 * snapshot and returns a new one. The step list is written whole the first time it is touched
 * (the defaults of the plan) so a later change of one row never moves another.
 */

export const NEEDS_KIND = 'needs';

type Steps = NonNullable<ClassGameSnapshot['steps']>;

/** A snapshot of a new needs game: the kind and the suggested rules and lengths, nothing typed yet. */
export function needsSnapshot(language?: string): ClassGameSnapshot {
	const rules = NEEDS_DEFAULT_RULES;

	return cleaned({
		questions: [],
		paragraphs: [],
		introVideos: [],
		settings: {
			classGameKind: NEEDS_KIND,
			tableSize: rules.tableSize,
			speakSeconds: rules.speakSeconds,
			proposalMaxWords: rules.proposalMaxWords,
			penSeconds: rules.penSeconds,
			goalShare: rules.goalShare,
		},
		steps: defaultNeedsSteps(rules),
		...(language ? { defaultLanguage: language, forceLanguage: true } : {}),
	});
}

export interface NeedsRulesPatch {
	tableSize?: number;
	speakSeconds?: number;
	proposalMaxWords?: number;
	/** Seconds one student holds the pen; 0 = no limit. */
	penSeconds?: number;
	goalShare?: number;
	/** About how many students; not a rule of the game itself. */
	classSize?: number;
	/** Rounds of investigation questions; 0 = the game has none. */
	questionRounds?: number;
	questionsPlace?: QuestionsPlace;
	/** Who divides the class; the computer is the unsaved default. */
	groupsBy?: GroupsBy;
}

const clamp = (value: number, min: number, max: number): number =>
	Math.min(max, Math.max(min, value));

/** The rules, the class size and the rounds of questions. A value outside its bounds is brought inside. */
export function setNeedsRules(
	snapshot: ClassGameSnapshot,
	patch: NeedsRulesPatch,
): ClassGameSnapshot {
	const next = { ...snapshot.settings };
	if (patch.tableSize !== undefined) next.tableSize = Math.round(patch.tableSize);
	if (patch.speakSeconds !== undefined) next.speakSeconds = Math.round(patch.speakSeconds);
	if (patch.proposalMaxWords !== undefined) {
		next.proposalMaxWords = Math.round(
			clamp(patch.proposalMaxWords, MIN_PROPOSAL_WORDS, MAX_PROPOSAL_WORDS),
		);
	}
	if (patch.penSeconds !== undefined) next.penSeconds = patch.penSeconds;
	if (patch.goalShare !== undefined) next.goalShare = clamp(patch.goalShare, MIN_GOAL_SHARE, 1);

	if (patch.classSize !== undefined) next.classSize = plannedClassSize(patch);
	if (patch.questionRounds !== undefined) next.questionRounds = questionRoundsOf(patch);
	if (patch.questionsPlace !== undefined) next.questionsPlace = patch.questionsPlace;

	if (patch.groupsBy === GROUPS_BY.students) next.groupsBy = patch.groupsBy;
	else if (patch.groupsBy !== undefined) delete next.groupsBy;

	// the clamps of the plan itself decide the rest: what is stored is what the game will run
	const rules = needsRulesOf(next);
	next.tableSize = rules.tableSize;
	next.speakSeconds = rules.speakSeconds;
	next.penSeconds = rules.penSeconds;

	return cleaned({ ...snapshot, settings: next });
}

const guidingRow = (): Steps[number] => ({
	key: NEEDS_STEP_KEY.guiding,
	seconds: NEEDS_DEFAULT_SECONDS.guiding,
});

/** The saved rows, or the plan's defaults when none are saved yet. */
function savedRows(snapshot: ClassGameSnapshot): Steps {
	return snapshot.steps && snapshot.steps.length > 0
		? snapshot.steps
		: defaultNeedsSteps(needsRulesOf(snapshot.settings));
}

/** The rows to change. The investigation questions get theirs when it is first changed: most games have none. */
function rowsWith(snapshot: ClassGameSnapshot, key: string): Steps {
	const rows = savedRows(snapshot);
	const isNew = key === NEEDS_STEP_KEY.guiding && !rows.some((row) => row.key === key);

	return isNew ? [...rows, guidingRow()] : rows;
}

export interface StepPatch {
	/** The length of a step that is not a round step, or the time to choose a question, in seconds. */
	seconds?: number;
	/** The writing time of a round step, in seconds. */
	writeSeconds?: number;
	/** The three timed parts of the rating, in seconds. */
	rateSeconds?: number;
	improveSeconds?: number;
	rateAgainSeconds?: number;
	/** The teacher's note ('' removes it). */
	teacherNote?: string;
}

const RATE_PARTS = ['rateSeconds', 'improveSeconds', 'rateAgainSeconds'] as const;

const isRatePatch = (patch: StepPatch): boolean =>
	RATE_PARTS.some((part) => patch[part] !== undefined);

/** The rating's row with a part changed; its length is the sum of its three parts. */
function withRateParts(row: Steps[number], patch: StepPatch): Steps[number] {
	const next = { ...row };
	for (const part of RATE_PARTS) {
		const typed = patch[part];
		if (typed !== undefined) next[part] = Math.round(typed);
	}
	const seconds = (part: (typeof RATE_PARTS)[number], fallback: number): number =>
		next[part] ?? fallback;
	next.seconds =
		seconds('rateSeconds', NEEDS_DEFAULT_SECONDS.rate) +
		seconds('improveSeconds', NEEDS_DEFAULT_SECONDS.improve) +
		seconds('rateAgainSeconds', NEEDS_DEFAULT_SECONDS.rateAgain);

	return next;
}

/**
 * Rows saved before the rating, as the plan reads them today (`buildNeedsPlan`): a rating row in
 * place of the comparison, and the two old defaults that pay for it as today's defaults. Once a
 * rating row is saved the plan reads every row as typed, so this keeps the lesson's length.
 */
function ratingRows(rows: Steps): Steps {
	const isLegacy =
		rows.some((row) => row.key === NEEDS_STEP_KEY.compare) &&
		!rows.some((row) => row.key === NEEDS_STEP_KEY.rate);
	if (!isLegacy) return rows;
	const [rate] = defaultNeedsSteps(NEEDS_DEFAULT_RULES).filter(
		(row) => row.key === NEEDS_STEP_KEY.rate,
	);

	return rows.map((row) => {
		if (row.key === NEEDS_STEP_KEY.compare) return { ...rate, ...noteOf(row) };
		if (
			row.key === NEEDS_STEP_KEY.groupProposal &&
			row.writeSeconds === LEGACY_DEFAULT_SECONDS.groupWrite
		) {
			return { ...row, writeSeconds: NEEDS_DEFAULT_SECONDS.groupWrite };
		}
		if (row.key === NEEDS_STEP_KEY.results && row.seconds === LEGACY_DEFAULT_SECONDS.results) {
			return { ...row, seconds: NEEDS_DEFAULT_SECONDS.results };
		}

		return row;
	});
}

const noteOf = ({ teacherNote }: Steps[number]): { teacherNote?: string } =>
	teacherNote ? { teacherNote } : {};

/** Changes one step's row. An unknown key changes nothing. */
export function setStep(
	snapshot: ClassGameSnapshot,
	key: string,
	patch: StepPatch,
): ClassGameSnapshot {
	assertTextCap(patch.teacherNote);
	const saved = rowsWith(snapshot, key);
	const rows = key === NEEDS_STEP_KEY.rate && isRatePatch(patch) ? ratingRows(saved) : saved;
	const steps = rows.map((row) => {
		if (row.key !== key) return row;
		const next = isRatePatch(patch) ? withRateParts(row, patch) : { ...row };
		if (patch.seconds !== undefined) next.seconds = Math.round(patch.seconds);
		if (patch.writeSeconds !== undefined) next.writeSeconds = Math.round(patch.writeSeconds);
		if (patch.teacherNote !== undefined) {
			if (patch.teacherNote.trim() === '') delete next.teacherNote;
			else next.teacherNote = patch.teacherNote;
		}

		return next;
	});

	return cleaned({ ...snapshot, steps });
}

/** "חזרה לזמנים המוצעים": every length back to the plan's defaults; the notes stay. */
export function resetStepLengths(snapshot: ClassGameSnapshot): ClassGameSnapshot {
	const notes = new Map(savedRows(snapshot).map((row) => [row.key, row.teacherNote]));
	const suggested = [
		...defaultNeedsSteps(needsRulesOf(snapshot.settings)),
		...(notes.has(NEEDS_STEP_KEY.guiding) ? [guidingRow()] : []),
	];
	const steps = suggested.map((row) => {
		const note = notes.get(row.key);

		return note ? { ...row, teacherNote: note } : row;
	});

	return cleaned({ ...snapshot, steps });
}
