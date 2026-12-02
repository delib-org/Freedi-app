import type { Statement } from '@freedi/shared-types';
import {
	GroupFacts,
	SCORE_AND_STRENGTH_RULES,
	SMALL_GROUP_FORBIDDEN_WORDING,
	buildGroupFacts,
	countRaters,
	describeAnswerRating,
	groupFactLines,
} from '../../summary/groupFacts';

/**
 * What the draft writer is told about WHO stands behind the suggestions.
 *
 * Same facts and thresholds as the AI summary (summary/groupFacts), worded for
 * a different text: a draft is a text of agreements, not a report on the
 * ratings. So the facts steer its tone, and may appear only as one short
 * clause where the draft already says where its agreements come from.
 *
 * Pure: no I/O. The declared N is resolved by whoever loads the sources.
 */

/** The slice of a draft source this module reads. */
export interface DraftGroupSource {
	statement: Pick<Statement, 'statement' | 'evaluation'>;
	suggestions: Array<{
		statementId: string;
		text: string;
		consensus: number;
		averageEvaluation: number;
		numberOfEvaluators: number;
	}>;
	/** N a human declared on the question or its top group; absent when none. */
	declaredPopulation?: number;
}

export function draftGroupOf(source: DraftGroupSource): GroupFacts {
	return buildGroupFacts({
		raters: countRaters(source.statement.evaluation?.asParentTotalEvaluators, source.suggestions),
		declaredPopulation: source.declaredPopulation,
	});
}

/** One source question: who rated, then its suggestions, strongest first. */
export function renderDraftSource(source: DraftGroupSource): string {
	const suggestions = source.suggestions.map(
		(s) => `[id=${s.statementId} | ${describeAnswerRating(s)}] ${s.text}`,
	);

	return `### Question: ${source.statement.statement}
Who took part:
${groupFactLines(draftGroupOf(source)).join('\n')}
Suggestions:
${suggestions.join('\n')}`;
}

/** How far the agreements under one question may be said to reach. */
function reachRule(facts: GroupFacts): string {
	const { raters, declaredPopulation } = facts;
	switch (facts.coverage) {
		case 'most':
			return `most of the declared group rated (${raters} of ${declaredPopulation}), so the text may speak as the group's own agreement.`;
		case 'part':
			return `only ${raters} of ${declaredPopulation} rated. Write these as what those who took part so far agreed on, not as the settled position of the whole group.`;
		case 'sample':
			return `the ${raters} raters are a small sample of a population of ${declaredPopulation}. Write these as an indication from a sample, put to the wider group for its response, NOT as the position of that population.`;
		default:
			return `the size of the group is not defined (${raters} people rated), so it is unknown how representative they are. Do not generalise to a wider public, community or population.`;
	}
}

function reachRules(sources: DraftGroupSource[]): string[] {
	return sources.map((source) => {
		const scope = sources.length > 1 ? `For "${source.statement.statement}": ` : 'Reach: ';

		return `- ${scope}${reachRule(draftGroupOf(source))}`;
	});
}

/** Wording rules about agreement and group size, for the draft's system prompt. */
export function renderDraftGroupRules(sources: DraftGroupSource[]): string {
	const rules = [
		...SCORE_AND_STRENGTH_RULES,
		'- A draft is a text of agreements, NOT a report on the ratings. Do not add a section, heading or paragraph about participation, ratings or statistics, and keep counts and ratings out of the agreement paragraphs. The "Who took part" facts steer the TONE of the text.',
		'- Only where the draft already says where its agreements come from (typically an opening paragraph), it carries ONE short clause about the group, true to the facts: how many people rated, and, as applies, that the group is small, that its size is not defined, or that the raters are a sample of a larger group. If the draft has no such place, say nothing about numbers. The rater counts and declared group size given to you are the only figures allowed for this.',
		...reachRules(sources),
	];
	if (sources.some((source) => draftGroupOf(source).isSmallGroup)) {
		rules.push(
			`- A SMALL group stands behind these suggestions. Do not use expressions such as ${SMALL_GROUP_FORBIDDEN_WORDING}. If the draft mentions the group at all, it calls it small.`,
		);
	}
	rules.push(
		'- These rules apply in the output language: express their meaning naturally in it, do not translate the English examples word for word.',
	);

	return `HOW TO TALK ABOUT AGREEMENT AND GROUP SIZE - FOLLOW STRICTLY:
${rules.join('\n')}`;
}
