import {
	MapFilterMetric,
	ResultsBy,
	Statement,
	StatementType,
	isTheme,
} from '@freedi/shared-types';
import { answerScore } from '@/helpers/ballot';

/**
 * The map's answer filter, as one value.
 *
 * It is stored in two fields: `filterMetric` (a score threshold) and
 * `topAnswersLimit` (show only the N top answers). Top answers is not a
 * `filterMetric` value because older builds and functions refuse a Statement
 * with an unknown picklist value; while it is on, `filterMetric` stays 'none'
 * so those builds simply show everything. Every surface reads and writes the
 * filter through this file, so the two fields never disagree.
 */
export type MapFilterChoice = MapFilterMetric | 'top';

/** Display order: no filter, then the plainest filter first. */
export const MAP_FILTER_CHOICES: readonly MapFilterChoice[] = [
	'none',
	'top',
	'consensus',
	'average',
];

export const TOP_ANSWERS_MIN = 1;
export const TOP_ANSWERS_MAX = 20;
export const TOP_ANSWERS_DEFAULT = 6;
/** -1 is the bottom of the score range: nothing is hidden. */
export const THRESHOLD_DEFAULT = -1;

/** The stored fields: shared `statementSettings.map` or a viewer's local override. */
export interface MapFilterFields {
	filterMetric?: MapFilterMetric;
	minConsensus?: number;
	minAverageEvaluation?: number;
	topAnswersLimit?: number;
}

export interface MapFilter {
	choice: MapFilterChoice;
	minConsensus: number;
	minAverageEvaluation: number;
	/** How many top answers to show; kept while another choice is on, for the slider. */
	topAnswersLimit: number;
}

export function clampTopAnswersLimit(value: number): number {
	if (!Number.isFinite(value)) return TOP_ANSWERS_DEFAULT;

	return Math.min(TOP_ANSWERS_MAX, Math.max(TOP_ANSWERS_MIN, Math.round(value)));
}

/**
 * The filter in effect. A viewer's local override replaces the shared filter
 * whole (it always carries every field it knows); otherwise the shared one.
 */
export function resolveMapFilter(
	local: MapFilterFields | null | undefined,
	shared: MapFilterFields | null | undefined,
): MapFilter {
	const source = local ?? shared ?? {};
	const limit = source.topAnswersLimit ?? 0;
	// An older build that picks a score filter writes only `filterMetric` and
	// leaves the limit behind, so a score filter wins over a stored limit.
	const isTop = limit > 0 && (source.filterMetric ?? 'none') === 'none';

	return {
		choice: isTop ? 'top' : (source.filterMetric ?? 'none'),
		minConsensus: source.minConsensus ?? THRESHOLD_DEFAULT,
		minAverageEvaluation: source.minAverageEvaluation ?? THRESHOLD_DEFAULT,
		topAnswersLimit: isTop ? clampTopAnswersLimit(limit) : TOP_ANSWERS_DEFAULT,
	};
}

/**
 * The filter this viewer's board applies. Which answers pass a score, or make
 * the top N, shows the ranking, so every filter rests until the viewer may see
 * the question's scores (`canSeeScore`): after rating, or as a host.
 */
export function activeFilterChoice(filter: MapFilter, canSeeScores: boolean): MapFilterChoice {
	return canSeeScores ? filter.choice : 'none';
}

/**
 * The fields to write for a new choice. Another choice writes a limit of 0
 * (off) rather than deleting the field, so a merge write clears it too.
 */
export function mapFilterChoicePatch(
	choice: MapFilterChoice,
	current: MapFilter,
): Required<Pick<MapFilterFields, 'filterMetric' | 'topAnswersLimit'>> {
	if (choice === 'top') {
		return { filterMetric: 'none', topAnswersLimit: clampTopAnswersLimit(current.topAnswersLimit) };
	}

	return { filterMetric: choice, topAnswersLimit: 0 };
}

/** The fields a local override stores: every field, so it replaces the shared filter whole. */
export function toLocalFilterFields(filter: MapFilter): Required<MapFilterFields> {
	const { choice } = filter;

	return {
		filterMetric: choice === 'top' ? 'none' : choice,
		minConsensus: filter.minConsensus,
		minAverageEvaluation: filter.minAverageEvaluation,
		topAnswersLimit: choice === 'top' ? filter.topAnswersLimit : 0,
	};
}

/** Answers a visible AI proposal stands in for (as functions' coveredBySynthesis). */
function coveredByAiProposal(statements: readonly Statement[]): Set<string> {
	const covered = new Set<string>();
	for (const statement of statements) {
		if (statement.hide || statement.isCluster !== true) continue;
		if (statement.derivedByPipeline !== 'synthesis') continue;
		(statement.integratedOptions ?? []).forEach((id) => covered.add(id));
	}

	return covered;
}

/**
 * The question's N top answers, over the whole question (not per theme),
 * ranked by its own "Top answers are chosen by". Candidates follow the
 * server's chosen-options rules: not hidden, not a theme, not an answer an AI
 * proposal stands in for. Ties go by id, as on the server, so every viewer sees
 * the same set and it agrees with the marked top answers.
 */
export function selectTopAnswerIds(
	statements: readonly Statement[],
	resultsBy: ResultsBy,
	limit: number,
): Set<string> {
	const covered = coveredByAiProposal(statements);
	const candidates = statements.filter(
		(statement) =>
			statement.statementType === StatementType.option &&
			!statement.hide &&
			!isTheme(statement) &&
			!covered.has(statement.statementId),
	);
	const ranked = [...candidates].sort(
		(a, b) =>
			answerScore(b, resultsBy) - answerScore(a, resultsBy) ||
			(a.statementId < b.statementId ? -1 : 1),
	);

	return new Set(ranked.slice(0, Math.max(0, limit)).map((statement) => statement.statementId));
}

/** Whether an answer shows under the filter (before any just-added exemption). */
export function passesMapFilter(
	statement: Statement,
	filter: Pick<MapFilter, 'choice' | 'minConsensus' | 'minAverageEvaluation'>,
	topIds: ReadonlySet<string> | null,
): boolean {
	switch (filter.choice) {
		case 'consensus':
			return (statement.consensus ?? 0) >= filter.minConsensus;
		case 'average':
			return (statement.evaluation?.averageEvaluation ?? 0) >= filter.minAverageEvaluation;
		case 'top':
			return topIds?.has(statement.statementId) ?? true;
		default:
			return true;
	}
}
