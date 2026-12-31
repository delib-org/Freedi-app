import { InferOutput, array, boolean, number, object, optional, record, string } from 'valibot';
import {
	ProposalBodySchema,
	comparableBody,
	textToModerate,
	type ProposalBody,
} from './proposalBody';

/**
 * Needs game: the small operational docs next to the game doc (architecture 2.2-2.5).
 * None of them is a Statement: a Statement would fire the platform's triggers and copy
 * a raw need with its author onto a doc the whole class can read (architecture 2.6).
 * Coverage is needId -> degree 0..1; kind A writes only 0 or 1.
 */

/** needId -> degree 0..1. */
export const CoverageSchema = record(string(), number());
export type Coverage = InferOutput<typeof CoverageSchema>;

/** `classRawNeeds/{mainId}--{uid}`. Server-written; the owner reads it, so the "כתבת" mark needs no public author map. */
export const ClassRawNeedSchema = object({
	mainId: string(),
	uid: string(),
	tableId: string(),
	/** One sentence. */
	text: string(),
	sentAt: number(),
	/** The language check could not answer: the teacher is asked to look. */
	uncheckedAt: optional(number()),
	/** The class need it joined, after the mix. Absent = not joined. */
	classNeedId: optional(string()),
	/** The mix that set `classNeedId`. */
	needsVersion: optional(number()),
});
export type ClassRawNeed = InferOutput<typeof ClassRawNeedSchema>;

/** `classNeedChoices/{mainId}--{uid}`. Owner-written; every tap is saved at once. */
export const ClassNeedChoiceSchema = object({
	mainId: string(),
	uid: string(),
	/** At most 3 need ids, in order. */
	ranked: array(string()),
	/** The version on screen when picked. */
	needsVersion: number(),
	confirmedAt: optional(number()),
	/** Set by the server for a latecomer's choice; scoring may read it (P4). */
	late: optional(boolean()),
	updatedAt: number(),
});
export type ClassNeedChoice = InferOutput<typeof ClassNeedChoiceSchema>;

export const SentProposalSchema = object({
	body: ProposalBodySchema,
	version: number(),
	sentAt: number(),
	sentBy: string(),
	hash: string(),
});
export type SentProposal = InferOutput<typeof SentProposalSchema>;

export const ProposalCheckResultSchema = object({
	hash: string(),
	/** What was checked, so that a phone sees whether the text changed since. */
	body: ProposalBodySchema,
	coverage: CoverageSchema,
	checkedAt: number(),
	needsVersion: number(),
});
export type ProposalCheckResult = InferOutput<typeof ProposalCheckResultSchema>;

/** What the entry check said of one sent text: is there at least one concrete step? Plain strings. */
export const PROPOSAL_ENTRY = {
	ok: 'ok',
	/** "Not a proposal yet": it stays out of the rating until the group fixes it or the teacher lets it in. */
	returned: 'returned',
	/** The check failed or was late: the text is in, and the teacher is asked to look. */
	unchecked: 'unchecked',
	/** A joke, or it names a person: in teacherCheck games it stays out until she decides. */
	look: 'look',
} as const;
/** Who decided: the teacher's word beats the AI's. */
export const ENTRY_BY = { ai: 'ai', teacher: 'teacher' } as const;

export const ProposalEntrySchema = object({
	/** The sent text it is about: another hash means the answer is stale. */
	hash: string(),
	state: string(),
	by: string(),
	checkedAt: number(),
});
export type ProposalEntry = InferOutput<typeof ProposalEntrySchema>;

/** 'teacherCheck' games: the sent text the teacher let through, one by one or with the bar's press. */
export const ProposalApprovalSchema = object({
	/** Of `sent`: a new text has another hash, and waits again. */
	hash: string(),
	at: number(),
	/** ENTRY_BY.teacher. */
	by: string(),
});
export type ProposalApproval = InferOutput<typeof ProposalApprovalSchema>;

/** What the class marked as missing in a group's proposal: per need, how many students. No names. */
export const ProposalMarksSchema = object({
	/** The text the marks are about. */
	hash: string(),
	/** needId -> students. Empty when nobody marked, or when too few rated the proposal. */
	counts: record(string(), number()),
	/** Students who rated it. */
	raters: optional(number()),
	/** The consensus score, -1..1, as on the podium. Absent when too few rated it. */
	score: optional(number()),
	/** What classmates wrote would make it better. No names, and in no order that tells who. */
	comments: optional(array(string())),
	builtAt: number(),
});
export type ProposalMarks = InferOutput<typeof ProposalMarksSchema>;

/** Why the text on screen when time ended could not count: the last sent version stands. */
export const UnsentDraftSchema = object({ problem: string(), at: number() });

/** A pen whose holder saved nothing for this long may be taken by another member. */
export const NEEDS_PEN_IDLE_MS = 30_000;

/** How many earlier versions a proposal keeps. `firestore.rules` holds the same number. */
export const NEEDS_UNDO_MAX_STEPS = 15;

/** `classGroupProposals/{tableId}`, one per group, created by the server when a member first takes the pen. */
export const ClassGroupProposalSchema = object({
	mainId: string(),
	tableId: string(),
	/** What is being written now. Written by the pen holder. */
	draft: optional(ProposalBodySchema),
	/** The last save, or when the holder took the pen. */
	draftAt: optional(number()),
	draftBy: optional(string()),
	/** Earlier versions of the draft, oldest first, for undo. Written with the draft. */
	history: optional(array(string())),
	sent: optional(SentProposalSchema),
	check: optional(ProposalCheckResultSchema),
	uncheckedAt: optional(number()),
	/** The teacher hid it: out of Compare and Results. */
	hiddenAt: optional(number()),
	/** Games that rate: the entry check of the sent text. */
	entry: optional(ProposalEntrySchema),
	approved: optional(ProposalApprovalSchema),
	/** 'teacherCheck' games: `returnKey` of the texts she sent back, oldest first. */
	returnedKeys: optional(array(string())),
	/** Games that rate: what the class marked, built when the improve part opens. */
	marks: optional(ProposalMarksSchema),
	/** Games that rate: the draft differed from what was sent when time ended, and could not be taken. */
	unsent: optional(UnsentDraftSchema),
});
export type ClassGroupProposal = InferOutput<typeof ClassGroupProposalSchema>;

/** How many texts she sent back a proposal remembers. */
export const RETURNED_KEPT = 10;

/** A text without what a group could change to get it in again: spaces, punctuation, case. */
export function returnKey(body: ProposalBody): string {
	const bare = textToModerate(body)
		.normalize('NFKC')
		.toLowerCase()
		.replace(/[\s\p{P}\p{Z}\p{C}]+/gu, '');

	return body.form === 'text' && bare !== '' ? bare : comparableBody(body);
}

/**
 * She sent a text of this group back before: every later text of theirs waits for her own
 * approval, a reworded one too, and no press for many lets it in.
 */
export const wasSentBack = ({ returnedKeys }: Pick<ClassGroupProposal, 'returnedKeys'>): boolean =>
	returnedKeys !== undefined && returnedKeys.length > 0;

/**
 * "Not a proposal yet": the text that is sent now was returned by the entry check, or it is one
 * she sent back before and has not approved since.
 */
export function isReturned({
	sent,
	entry,
	approved,
	returnedKeys,
}: Pick<ClassGroupProposal, 'sent' | 'entry' | 'approved' | 'returnedKeys'>): boolean {
	if (sent === undefined) return false;
	if (entry?.hash === sent.hash && entry.state === PROPOSAL_ENTRY.returned) return true;

	return approved?.hash !== sent.hash && returnedKeys?.includes(returnKey(sent.body)) === true;
}

/**
 * `classAwayMarks/{mainId}--{uid}`: written by the student's own phone when it leaves the game and
 * when it returns (`awayAt` removed). Not on the subscription, which group members read.
 */
export const ClassAwayMarkSchema = object({
	mainId: string(),
	uid: string(),
	/** Since when the phone is not on the game; absent while it is. */
	awayAt: optional(number()),
	updatedAt: number(),
});
export type ClassAwayMark = InferOutput<typeof ClassAwayMarkSchema>;

/** One proposal in a student's hand. `key` is opaque: a phone never learns which group wrote it. */
export const RatingCardSchema = object({
	key: string(),
	body: ProposalBodySchema,
	/** 1: the first rating part; 2: rating again, after the groups improved. */
	round: number(),
	/** Sets are numbered per student, from 1. The first set of a round is the minimum. */
	set: number(),
	/** When it was handed out (ms). */
	at: number(),
	/** The group changed its text in the improve part: "rate it again". */
	improved: optional(boolean()),
});
export type RatingCard = InferOutput<typeof RatingCardSchema>;

/**
 * `classProposalRatings/{mainId}--{uid}`: what one student holds and rated. The owner reads
 * it and nobody else; only the server writes it. Not an `evaluation`: those are readable by
 * the class and their trigger writes a live score (IA needs-consensus 2).
 */
export const ClassProposalRatingsSchema = object({
	mainId: string(),
	uid: string(),
	/** In the order handed out. A hidden or replaced proposal leaves the list. */
	cards: array(RatingCardSchema),
	/** key -> face (-1, -0.5, 0, 0.5, 1). Faces of a text that changed stay here and count for nothing. */
	ratings: record(string(), number()),
	/** key -> need id, or 'none'. */
	missing: record(string(), string()),
	/** key -> what would make it better, in this student's words. */
	comments: optional(record(string(), string())),
	/** Proposals that can still be handed to this student. */
	left: number(),
	updatedAt: number(),
});
export type ClassProposalRatings = InferOutput<typeof ClassProposalRatingsSchema>;

/** One text of one group that was ever in the rating, behind its opaque key. */
export const RatingPoolEntrySchema = object({
	key: string(),
	tableId: string(),
	/** The same text sent again finds its key, and with it its ratings. */
	hash: string(),
	version: number(),
	body: ProposalBodySchema,
	/** In play now: the group's current text, not hidden, not returned. */
	active: boolean(),
	/** It replaced another text of its group. */
	improved: optional(boolean()),
});
export type RatingPoolEntry = InferOutput<typeof RatingPoolEntrySchema>;

/** `classNeedsGames/{mainId}/server/ratingPool`: which group and text is behind each key. Server only. */
export const ClassRatingPoolSchema = object({
	proposals: array(RatingPoolEntrySchema),
	syncedAt: number(),
});
export type ClassRatingPool = InferOutput<typeof ClassRatingPoolSchema>;

/**
 * `classNeedsGames/{mainId}/server/ratingCounts`: per key, so that handing out a set reads one
 * doc and not every student's. Written by increments only; rebuilt whenever a rating part opens.
 */
export const ClassRatingCountsSchema = object({
	/** Ratings, and cards handed out that may still be rated: what "least rated first" sorts by. */
	load: record(string(), number()),
	/** Ratings given. */
	rated: record(string(), number()),
});
export type ClassRatingCounts = InferOutput<typeof ClassRatingCountsSchema>;

/** One proposal dealt to a student. `key` is opaque, so a phone never learns which group wrote it. */
export const DealtProposalSchema = object({ key: string(), body: ProposalBodySchema });
export type DealtProposal = InferOutput<typeof DealtProposalSchema>;

/** `classComparisons/{mainId}--{uid}`. Dealt by the server; the owner writes `placements` and `doneAt`. */
export const ClassComparisonSchema = object({
	mainId: string(),
	uid: string(),
	/** "Not my group's" means the group at this moment. */
	tableIdAtDeal: string(),
	/** The need ids this student judges. */
	rows: array(string()),
	/** 2 or 3 proposals (fewer once the teacher hid one); the letter א / ב / ג is the index. */
	dealt: array(DealtProposalSchema),
	needsVersion: number(),
	dealtAt: number(),
	/** needId -> key. */
	placements: optional(record(string(), string())),
	doneAt: optional(number()),
});
export type ClassComparison = InferOutput<typeof ClassComparisonSchema>;

/** `classProposalChecks/{mainId}--{hash}`: the server-only cache of one check. */
export const ClassProposalCheckSchema = object({
	/** So permanent delete can find the cache of a game by query. */
	mainId: string(),
	coverage: CoverageSchema,
	model: string(),
	promptVersion: string(),
	needsVersion: number(),
	createdAt: number(),
});
export type ClassProposalCheck = InferOutput<typeof ClassProposalCheckSchema>;

/** One dealt proposal behind its opaque key. */
export const FinalProposalSchema = object({
	key: string(),
	tableId: string(),
	/** The sent version that was dealt. */
	version: number(),
	body: ProposalBodySchema,
});
export type FinalProposal = InferOutput<typeof FinalProposalSchema>;

/** `classNeedsGames/{mainId}/server/finals`: which group is behind each dealt key. Server only. */
export const ClassNeedsFinalsSchema = object({
	needsVersion: number(),
	dealtAt: number(),
	proposals: array(FinalProposalSchema),
});
export type ClassNeedsFinals = InferOutput<typeof ClassNeedsFinalsSchema>;
