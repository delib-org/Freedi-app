import { InferOutput, array, boolean, number, object, optional, record, string } from 'valibot';
import { ProposalBodySchema } from './proposalBody';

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
});
export type ClassGroupProposal = InferOutput<typeof ClassGroupProposalSchema>;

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
