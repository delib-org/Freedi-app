/**
 * The prompt for the AI record of a question stage: what the room answered,
 * band by band.
 *
 * The bands are Agora's own (C_p, see `models/agora/questionSummary`) and are
 * decided before the model is called. What the model is told about WHO stands
 * behind each answer, and how it may word that, is the same as in every other
 * app's summary (groupFacts in shared-types): raters and average rating per
 * answer, how many of the session's students rated, the score kept out of the
 * prose, and high ratings never called weak agreement because few gave them.
 *
 * Pure: no I/O.
 */

import {
	AgoraCarriedAnswer,
	AgoraCpBand,
	OUTPUT_LANGUAGE_RULE,
	QUESTION_GROUP_WORDING,
	SCORE_AND_STRENGTH_RULES,
	buildGroupFacts,
	cpOf,
	describeAnswerRating,
	groupFactLines,
	groupReachRules,
} from '@freedi/shared-types';
import type { GroupFacts, GroupWording } from '@freedi/shared-types';

/**
 * Agora has no declared N. What it knows is how many students joined the
 * session, so that is the group the record may speak for.
 */
export const AGORA_GROUP_WORDING: GroupWording = {
	...QUESTION_GROUP_WORDING,
	population: 'Students who joined this session',
	populationUnknown: 'It is not known how many students are in the session.',
};

/** The band as the prompt names it — plain words, so the model bands as we do */
const BAND_BRIEF: Record<AgoraCpBand, string> = {
	strong: 'the room is firmly behind these — high agreement AND enough raters to trust it',
	emerging: 'real support that is not yet firm — a mild yes, or too few raters to be sure',
	contested: 'no agreement here — the room is split, or leans against',
	unrated: 'nobody weighed these at all',
};

export interface QuestionRecordBand {
	band: AgoraCpBand;
	rows: readonly AgoraCarriedAnswer[];
}

export interface QuestionRecordPromptInput {
	question: string;
	/** The carried answers, already banded, strongest band first. */
	groups: readonly QuestionRecordBand[];
	/** Distinct students who rated at least one answer of the question. */
	raters: number;
	/** Students who joined the session; 0 or absent when unknown. */
	sessionStudents?: number;
	language: string;
}

export function questionRecordGroupOf(
	input: Pick<QuestionRecordPromptInput, 'raters' | 'sessionStudents'>,
): GroupFacts {
	return buildGroupFacts({ raters: input.raters, declaredPopulation: input.sessionStudents });
}

/** The answers of one band, as the prompt lists them */
function bandLines(rows: readonly AgoraCarriedAnswer[]): string {
	return rows
		.map((row) => {
			const rating = describeAnswerRating({
				consensus: cpOf(row),
				averageEvaluation: row.mean,
				numberOfEvaluators: row.raters,
			});

			return `- [${rating}] ${row.statement}`;
		})
		.join('\n');
}

function agreementRules(group: GroupFacts): string {
	const rules = [
		...SCORE_AND_STRENGTH_RULES,
		'- A band says how firmly the WHOLE room is known to stand behind its answers. When you explain why a band is weaker, use the facts you were given: few students rated it (say how many of how many), or those who rated were split or lukewarm (the average rating). Never describe high ratings as weak agreement; say that not enough of the room has weighed in yet.',
		...groupReachRules(group, AGORA_GROUP_WORDING),
		OUTPUT_LANGUAGE_RULE,
	];

	return `HOW TO TALK ABOUT AGREEMENT AND GROUP SIZE - FOLLOW STRICTLY:
${rules.join('\n')}`;
}

function systemPrompt(group: GroupFacts, language: string): string {
	return `You write the record of what a small group answered to a question, for the group itself — students and their teacher — to read in the next step of their conversation. The answers are already sorted into consensus bands for you; the band, not your own judgement, decides how firmly you may say the group holds something. Respond ONLY with JSON: {"summary": string, "bands": [{"band": string, "text": string}]}. "summary" is ONE sentence in language "${language}" saying where the group as a whole stands. Each "bands" entry echoes a band key you were given and holds 1-2 sentences in language "${language}" about THAT band's answers only: name their shared theme concretely, and for a weaker band say plainly why it is weaker (few raters, or a split room) without scolding anyone. Neutral, concrete, never invents an answer nobody gave, never crowns a band as the winner.

${agreementRules(group)}`;
}

function userPrompt(input: QuestionRecordPromptInput, group: GroupFacts): string {
	return [
		`Question: ${input.question}`,
		'',
		'Who took part:',
		...groupFactLines(group, AGORA_GROUP_WORDING),
		'',
		'Bands, strongest first. Each answer shows how many students rated it and their average rating. The band was set by the internal ranking score: the average rating with a penalty for how few people rated.',
		...input.groups.map(
			(band) => `\n## band "${band.band}" — ${BAND_BRIEF[band.band]}\n${bandLines(band.rows)}`,
		),
	].join('\n');
}

export function buildQuestionRecordPrompt(input: QuestionRecordPromptInput): {
	system: string;
	user: string;
} {
	const group = questionRecordGroupOf(input);

	return { system: systemPrompt(group, input.language), user: userPrompt(input, group) };
}
