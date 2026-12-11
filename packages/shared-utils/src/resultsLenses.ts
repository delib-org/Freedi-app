import {
	CutoffBy,
	DEFAULT_MIN_EVALUATORS,
	Role,
	SortType,
	StatementType,
	buildSynthMembershipMap,
	defaultResultsSettings,
	type ProcessTool,
	type ResultsSettings,
	type Statement,
} from '@freedi/shared-types';

/**
 * The three ways Freedi apps rank the answers of one question. Pure: no
 * Firestore, no React. Each rule is a port of what the app itself does, so a
 * manager reading results in Studio sees the order the room would see.
 *
 *  - main:          src/view/pages/statement/components/questionScreen/resultsLogic.ts
 *  - massConsensus: apps/mass-consensus/src/lib/firebase/queries.ts (getAllSolutionsSorted)
 *  - join:          apps/join/src/lib/store.ts (getVisibleOptions, getOrganizerSuggestions)
 *
 * The apps keep their own copies for now; if one of them changes its rule,
 * change it here too (the tests name the rule each case is about).
 */

export type ResultsLens = Extract<ProcessTool, 'main' | 'massConsensus' | 'join'>;

export const RESULTS_LENSES: readonly ResultsLens[] = ['main', 'massConsensus', 'join'];

/** Mass Consensus lists the first 100 answers and no more. */
export const MC_RESULTS_LIMIT = 100;

/** Fewer raters than this and an answer's score says little (the Main app's own bar). */
export const MIN_RATERS = DEFAULT_MIN_EVALUATORS;

const SCORE_SCALE = 100;
/** The bands, on the -100..+100 scale people read (same numbers as the Main app). */
const BAND_BROAD_MIN = 60;
const BAND_PARTIAL_MIN = 30;
const BAND_SPLIT_MIN = -10;
const NO_MANUAL_POSITION = Number.POSITIVE_INFINITY;

export type AgreementBand = 'broad' | 'partial' | 'split' | 'opposition';

/** Why a lens did not rank the way the app's own setting says, when it could not. */
export type LensNote = 'randomFallback' | 'newestFallback';

export interface RankedAnswer {
	statementId: string;
	text: string;
	/** Agreement, -1..1: the Main app's score (`evaluation.agreement`, else `consensus`). */
	score: number;
	/** `evaluation.averageEvaluation`, -1..1. */
	average: number;
	/** How many people rated it (a count, never who). */
	ratedCount: number;
	/** Fewer than MIN_RATERS raters. */
	tooFew: boolean;
	/** Main lens only: the plain-language band of the score; absent when too few rated. */
	band?: AgreementBand;
	/** Main lens only: inside the question's leading group. */
	leading: boolean;
	/** Join lens only: counts of `joined[]` and `organizers[]`. */
	activists: number;
	organizers: number;
	/** A synthesis or topic cluster rather than one person's answer. */
	isCluster: boolean;
}

export interface LensRanking {
	lens: ResultsLens;
	answers: RankedAnswer[];
	/** Join lens only: the facilitator's own answers, listed apart. */
	facilitatorAnswers: RankedAnswer[];
	/** Main lens: how many of the first `answers` are the leading group. */
	leadingCount: number;
	/** Answers hidden by an admin: in no lens, still in the export. */
	hiddenCount: number;
	/** Answers the lens leaves off the end of its list (Mass Consensus: past the first 100). */
	omittedCount: number;
	/** Join lens: the question's own sort is not a ranking, so consensus was used. */
	note: LensNote | null;
	/** Join lens: the facilitator placed the answers by hand. */
	manualOrder: boolean;
}

export interface LensInput {
	/** The question itself; its settings drive the lens. Optional while it loads. */
	question?: Statement;
	/** The children of the question, any type, hidden ones included. */
	children: readonly Statement[];
}

// ─── shared small readers ──────────────────────────────────────────────────

/** The Main app's score: a non-zero agreement, else consensus, else agreement. */
export function agreementScore(statement: Statement): number {
	const agreement = statement.evaluation?.agreement;
	if (typeof agreement === 'number' && agreement !== 0) return agreement;

	return statement.consensus ?? agreement ?? 0;
}

export function ratedCountOf(statement: Statement): number {
	return statement.evaluation?.numberOfEvaluators ?? 0;
}

/** A -1..1 score as a whole number from -100 to 100 (never -0). */
export function toDisplayScore(score: number): number {
	if (!Number.isFinite(score)) return 0;
	const clamped = Math.max(-1, Math.min(1, score));
	const rounded = Math.round(Math.abs(clamped) * SCORE_SCALE);
	if (rounded === 0) return 0;

	return clamped < 0 ? -rounded : rounded;
}

/** The band of a score (Main lens); an answer with too few raters has none. */
export function bandOf(score: number, ratedCount: number): AgreementBand | undefined {
	if (ratedCount < MIN_RATERS) return undefined;
	const display = toDisplayScore(score);
	if (display >= BAND_BROAD_MIN) return 'broad';
	if (display >= BAND_PARTIAL_MIN) return 'partial';
	if (display > BAND_SPLIT_MIN) return 'split';

	return 'opposition';
}

function isOption(statement: Statement): boolean {
	return statement.statementType === StatementType.option;
}

function optionsOf(children: readonly Statement[]): Statement[] {
	return children.filter(isOption);
}

function hiddenCountOf(children: readonly Statement[]): number {
	return optionsOf(children).filter((child) => child.hide === true).length;
}

function toRanked(statement: Statement, leading = false): RankedAnswer {
	const score = agreementScore(statement);
	const ratedCount = ratedCountOf(statement);

	return {
		statementId: statement.statementId,
		text: statement.statement,
		score,
		average: statement.evaluation?.averageEvaluation ?? 0,
		ratedCount,
		tooFew: ratedCount < MIN_RATERS,
		band: bandOf(score, ratedCount),
		leading,
		activists: statement.joined?.length ?? 0,
		organizers: statement.organizers?.length ?? 0,
		isCluster: statement.isCluster === true,
	};
}

function byCreatedAtAsc(a: Statement, b: Statement): number {
	return a.createdAt - b.createdAt;
}

function byCreatedAtDesc(a: Statement, b: Statement): number {
	return (b.createdAt ?? 0) - (a.createdAt ?? 0);
}

// ─── Freedi (main app) ─────────────────────────────────────────────────────

/** Answers that take part in results: visible, and not a pipeline cluster (syntheses count). */
export function mainRankable(children: readonly Statement[]): Statement[] {
	const unique = new Map<string, Statement>();
	optionsOf(children)
		.filter((p) => !p.hide && (!p.isCluster || p.derivedByPipeline === 'synthesis'))
		.forEach((p) => unique.set(p.statementId, p));

	return [...unique.values()];
}

/** Rated answers first by agreement, unrated ones after in creation order. */
function mainOrder(answers: Statement[]): Statement[] {
	return answers.sort((a, b) => {
		const aRated = ratedCountOf(a) > 0;
		const bRated = ratedCountOf(b) > 0;
		if (aRated !== bRated) return aRated ? -1 : 1;
		if (aRated) {
			const diff = agreementScore(b) - agreementScore(a);
			if (diff !== 0) return diff;
		}

		return byCreatedAtAsc(a, b);
	});
}

/** The question's results selection, defaults filled in (the app's `resolveResultsSelection`). */
function resultsSelection(settings: ResultsSettings | undefined): {
	cutoffBy: CutoffBy;
	numberOfResults: number;
	cutoffNumber: number;
} {
	return {
		cutoffBy: settings?.cutoffBy ?? defaultResultsSettings.cutoffBy ?? CutoffBy.topOptions,
		numberOfResults: Math.max(
			1,
			Math.round(settings?.numberOfResults ?? defaultResultsSettings.numberOfResults ?? 1),
		),
		cutoffNumber: settings?.cutoffNumber ?? defaultResultsSettings.cutoffNumber ?? 0,
	};
}

/** How many of the ranked answers lead under the question's own results selection. */
function leadingCountOf(ranked: Statement[], settings: ResultsSettings | undefined): number {
	const { cutoffBy, numberOfResults, cutoffNumber } = resultsSelection(settings);
	const rated = ranked.filter((p) => ratedCountOf(p) > 0);

	if (cutoffBy === CutoffBy.all) return rated.length;
	if (cutoffBy === CutoffBy.aboveThreshold) {
		return rated.filter((p) => agreementScore(p) >= cutoffNumber).length;
	}

	return Math.min(numberOfResults, rated.length);
}

function rankMain({ question, children }: LensInput): LensRanking {
	const ranked = mainOrder(mainRankable(children));
	// Only rated answers can lead and they come first, so the leaders are a prefix.
	const leadingCount = leadingCountOf(ranked, question?.resultsSettings);

	return {
		lens: 'main',
		answers: ranked.map((statement, index) => toRanked(statement, index < leadingCount)),
		facilitatorAnswers: [],
		leadingCount,
		hiddenCount: hiddenCountOf(children),
		omittedCount: 0,
		note: null,
		manualOrder: false,
	};
}

// ─── Mass Consensus ────────────────────────────────────────────────────────

function mcScore(statement: Statement): number {
	return statement.evaluation?.agreement ?? statement.consensus ?? 0;
}

function rankMassConsensus({ children }: LensInput): LensRanking {
	const all = optionsOf(children);
	// A live synthesis stands in for the originals it merged: they leave the list.
	const merged = buildSynthMembershipMap(all);
	const ranked = all
		.filter((statement) => !statement.hide && !merged.has(statement.statementId))
		.sort((a, b) => mcScore(b) - mcScore(a) || ratedCountOf(b) - ratedCountOf(a));

	return {
		lens: 'massConsensus',
		answers: ranked.slice(0, MC_RESULTS_LIMIT).map((statement) => toRanked(statement)),
		facilitatorAnswers: [],
		leadingCount: 0,
		hiddenCount: hiddenCountOf(children),
		omittedCount: Math.max(0, ranked.length - MC_RESULTS_LIMIT),
		note: null,
		manualOrder: false,
	};
}

// ─── Join ──────────────────────────────────────────────────────────────────

function joinSortFn(sortType: SortType | undefined): (a: Statement, b: Statement) => number {
	if (sortType === SortType.averageEvaluation) {
		return (a, b) =>
			(b.evaluation?.averageEvaluation ?? 0) - (a.evaluation?.averageEvaluation ?? 0);
	}

	return (a, b) => (b.consensus ?? 0) - (a.consensus ?? 0);
}

/** `random` and `newest` order the room's list but rank nothing: consensus stands in, and says so. */
function joinFallbackNote(sortType: SortType | undefined): LensNote | null {
	if (sortType === SortType.random) return 'randomFallback';
	if (sortType === SortType.newest) return 'newestFallback';

	return null;
}

function orderByManual(
	answers: Statement[],
	manualOrder: readonly string[],
	tiebreak: (a: Statement, b: Statement) => number,
): Statement[] {
	const index = new Map(manualOrder.map((id, position) => [id, position]));

	return answers.sort((a, b) => {
		const aIndex = index.get(a.statementId) ?? NO_MANUAL_POSITION;
		const bIndex = index.get(b.statementId) ?? NO_MANUAL_POSITION;
		if (aIndex !== bIndex) return aIndex < bIndex ? -1 : 1;

		return tiebreak(a, b);
	});
}

/** With condensation on its join surface, originals inside a cluster give way to the cluster. */
function dropCondensedOriginals(options: Statement[], all: Statement[], question?: Statement) {
	const condensation = question?.statementSettings?.condensation;
	const visibility =
		condensation?.enabled === true ? (condensation.visibility?.join ?? 'clusters-only') : 'both';
	if (visibility !== 'clusters-only') return options;

	const memberOf = new Set<string>();
	for (const option of all) {
		if (option.isCluster === true && Array.isArray(option.integratedOptions)) {
			option.integratedOptions.forEach((id) => memberOf.add(id));
		}
	}

	return options.filter((option) => option.isCluster === true || !memberOf.has(option.statementId));
}

function isJoinVisible(option: Statement): boolean {
	return option.hide !== true && option.joinStatus !== 'failed';
}

function rankJoinCrowd(question: Statement | undefined, all: Statement[]): Statement[] {
	const settings = question?.statementSettings;
	const manualOrder = settings?.manualOptionOrder;
	const sortFn = joinSortFn(settings?.defaultSortType);

	let options = all
		.filter((option) => option.creatorRole !== Role.admin && isJoinVisible(option))
		.sort(sortFn);
	if (manualOrder && manualOrder.length > 0) options = orderByManual(options, manualOrder, sortFn);
	options = dropCondensedOriginals(options, all, question);

	// The threshold filters only when the facilitator chose "above a value".
	const resultsSettings = question?.resultsSettings;
	if (resultsSettings?.cutoffBy === CutoffBy.aboveThreshold) {
		const cutoff = resultsSettings.cutoffNumber ?? resultsSettings.minConsensus;
		if (cutoff != null) options = options.filter((option) => (option.consensus ?? 0) >= cutoff);
	}

	// Answers the facilitator pinned stay, whatever their score.
	const seen = new Set(options.map((option) => option.statementId));
	const forced = all.filter(
		(option) =>
			option.forceShow === true &&
			isJoinVisible(option) &&
			option.creatorRole !== Role.admin &&
			!seen.has(option.statementId),
	);

	return [...options, ...forced];
}

function rankJoinFacilitator(question: Statement | undefined, all: Statement[]): Statement[] {
	const manualOrder = question?.statementSettings?.manualOrganizerOrder;
	const own = all.filter((option) => option.creatorRole === Role.admin && isJoinVisible(option));

	if (Array.isArray(manualOrder) && manualOrder.length > 0) {
		return orderByManual(own, manualOrder, byCreatedAtDesc);
	}

	return own.sort(byCreatedAtDesc);
}

function rankJoin({ question, children }: LensInput): LensRanking {
	const all = optionsOf(children);
	const manualOrder = question?.statementSettings?.manualOptionOrder;
	const isManual = Array.isArray(manualOrder) && manualOrder.length > 0;
	const sortType = question?.statementSettings?.defaultSortType;

	return {
		lens: 'join',
		answers: rankJoinCrowd(question, all).map((statement) => toRanked(statement)),
		facilitatorAnswers: rankJoinFacilitator(question, all).map((statement) =>
			toRanked(statement),
		),
		leadingCount: 0,
		hiddenCount: hiddenCountOf(children),
		omittedCount: 0,
		note: isManual ? null : joinFallbackNote(sortType),
		manualOrder: isManual,
	};
}

// ─── entry points ──────────────────────────────────────────────────────────

/** The answers of one question, ranked the way the given app would. */
export function rankForLens(lens: ResultsLens, input: LensInput): LensRanking {
	if (lens === 'massConsensus') return rankMassConsensus(input);
	if (lens === 'join') return rankJoin(input);

	return rankMain(input);
}

export function isResultsLens(value: unknown): value is ResultsLens {
	return RESULTS_LENSES.some((lens) => lens === value);
}

/** The lens an activity opens in: its own tool's, Freedi when the tool has no lens. */
export function defaultLensOf(tool: ProcessTool | undefined): ResultsLens {
	return isResultsLens(tool) ? tool : 'main';
}

/** True when the three lenses list the answers in the very same order. */
export function lensesAgree(input: LensInput): boolean {
	const orders = RESULTS_LENSES.map((lens) => {
		const ranking = rankForLens(lens, input);

		return [...ranking.answers, ...ranking.facilitatorAnswers]
			.map((answer) => answer.statementId)
			.join('|');
	});

	return orders.every((order) => order === orders[0]);
}

/** What the question's list can say about itself, before any answer is read. */
export type QuestionReading = 'noAnswers' | 'noneRated' | 'tooEarly' | 'readable';

export function readingOf(ranking: LensRanking): QuestionReading {
	const everyone = [...ranking.answers, ...ranking.facilitatorAnswers];
	if (everyone.length === 0) return 'noAnswers';
	if (everyone.every((answer) => answer.ratedCount === 0)) return 'noneRated';
	if (everyone.every((answer) => answer.tooFew)) return 'tooEarly';

	return 'readable';
}

/** The host switched live results off: the manager sees what the room does not. */
export function areResultsHiddenFromParticipants(question: Statement | undefined): boolean {
	return question?.statementSettings?.showEvaluation === false;
}
