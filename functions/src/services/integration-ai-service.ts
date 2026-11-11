import { logger } from 'firebase-functions';
import {
	LLM_MODEL_FAST,
	LLM_MODEL_HEAVY,
	getGenAI,
	type CompatGenerativeModel,
} from '../config/gemini';
import { Statement, StatementEvaluation } from '@freedi/shared-types';
import { getParagraphsText } from '../helpers';
import { resolveSynthesisModel } from './synthesis-model-resolver';

/**
 * Statement with evaluation data for integration
 */
export interface StatementWithEvaluation {
	statementId: string;
	statement: string;
	paragraphsText?: string;
	numberOfEvaluators: number;
	consensus: number;
	sumEvaluations: number;
}

/**
 * Result of finding similar statements for integration
 */
export interface SimilarForIntegrationResult {
	sourceStatement: StatementWithEvaluation;
	similarStatements: StatementWithEvaluation[];
}

/**
 * Result of generating an integrated suggestion
 */
export interface IntegratedSuggestionResult {
	title: string;
	description: string;
}

/**
 * A synthesized proposal: a NEW actionable solution drawn from the inputs,
 * not just a merged paraphrase. Includes paragraphs (rich body) and a
 * cached single-paragraph description for cards.
 *
 * When the source set spans incompatible solution directions, the
 * generator can refuse to synthesize and return a split proposal so the
 * admin can commit two separate syntheses instead of one.
 */
export interface SynthesizedProposalResult {
	cannotSynthesize: false;
	/** Always absent/false on a real synthesis; lets callers narrow on `failed`. */
	failed?: false;
	title: string;
	description: string;
	paragraphs: string[];
}

export interface CannotSynthesizeResult {
	cannotSynthesize: true;
	failed?: false;
	reason: string;
	/**
	 * Optional grouping of source statementIds into directionally-coherent
	 * sub-groups. Each inner array is a candidate synthesis; if present,
	 * the admin UI can offer one-click split.
	 */
	splitProposal?: string[][];
}

/**
 * The writer call itself failed (model error, timeout, unparseable JSON, or an
 * answer with no title). This is NOT an approval and NOT a refusal: callers must
 * treat it as the non-merging answer — never create, merge or rewrite anything
 * from it ("a failure never creates, merges or rewrites anything").
 */
export interface SynthesisFailedResult {
	cannotSynthesize: false;
	failed: true;
	reason: string;
}

export type SynthesisGenerationResult =
	| SynthesizedProposalResult
	| CannotSynthesizeResult
	| SynthesisFailedResult;

/**
 * A cached singleton instance of the GenerativeModel.
 */
const _integrationModels = new Map<string, CompatGenerativeModel>();

/**
 * Initializes and retrieves the Generative AI model for integration tasks.
 */
async function getIntegrationModel(
	modelName: string = LLM_MODEL_HEAVY,
): Promise<CompatGenerativeModel> {
	// Cached per model NAME, not as a single instance: the synthesis model is
	// now per-question (premium → heavy, standard → fast), so a standard event
	// and a premium event in the same instance need different cached models.
	const cached = _integrationModels.get(modelName);
	if (cached) return cached;

	try {
		const genAI = getGenAI();
		const model = genAI.getGenerativeModel({
			model: modelName,
			generationConfig: {
				responseMimeType: 'application/json',
				temperature: 0.4, // Slightly higher for creative merging
			},
		});
		_integrationModels.set(modelName, model);

		return model;
	} catch (error) {
		logger.error('Error initializing integration model', error);
		throw error;
	}
}

/**
 * Combined result type for finding similar and generating suggestion
 */
interface FindAndGenerateResult {
	similarStatements: StatementWithEvaluation[];
	suggestedTitle?: string;
	suggestedDescription?: string;
}

/**
 * OPTIMIZED: Single AI call to find similar statements AND generate merged suggestion
 * This combines what was previously two separate API calls for better performance
 */
export async function findSimilarAndGenerateSuggestion(
	targetStatement: Statement,
	allStatements: Statement[],
	questionContext: string,
): Promise<FindAndGenerateResult> {
	// Filter out the target statement and hidden statements
	const otherStatements = allStatements.filter(
		(s) => s.statementId !== targetStatement.statementId && !s.hide,
	);

	if (otherStatements.length === 0) {
		logger.info('No other statements to compare against');

		return { similarStatements: [] };
	}

	// Format statements compactly for AI
	const statementsForAI = otherStatements.map((s) => ({
		id: s.statementId,
		t: s.statement, // title
		d: getParagraphsText(s.paragraphs), // paragraphs text
		e:
			(s.evaluation as { numberOfEvaluators?: number })?.numberOfEvaluators ||
			s.totalEvaluators ||
			0, // evaluators
	}));

	// Detect language for output
	const isHebrew = /[\u0590-\u05FF]/.test(targetStatement.statement);
	const isArabic = /[\u0600-\u06FF]/.test(targetStatement.statement);
	const langHint = isHebrew ? 'Output in Hebrew.' : isArabic ? 'Output in Arabic.' : '';

	// Single optimized prompt for both tasks
	const prompt = `Find similar suggestions to merge and generate a merged version.

TARGET: "${targetStatement.statement}"${getParagraphsText(targetStatement.paragraphs) ? ` - ${getParagraphsText(targetStatement.paragraphs)}` : ''}
CONTEXT: "${questionContext}"

CANDIDATES (id, title, desc, evaluators):
${statementsForAI.map((s) => `${s.id}|${s.t}|${s.d}|${s.e}`).join('\n')}

TASK:
1. Find IDs with 60%+ semantic similarity to TARGET
2. If found, generate merged title (<100 chars) and description (10-50 words) combining TARGET + similar ones. Weight by evaluator count. ${langHint}

JSON: {"similarIds":["id1"...],"mergedTitle":"...","mergedDesc":"..."}
If none similar: {"similarIds":[],"mergedTitle":"","mergedDesc":""}`;

	try {
		const model = await getIntegrationModel();
		const result = await model.generateContent(prompt);
		let responseText = result.response.text();

		// Strip markdown code blocks if present
		responseText = responseText
			.replace(/```json\s*/gi, '')
			.replace(/```\s*/g, '')
			.trim();

		logger.info('AI integration response:', { len: responseText.length });

		const parsed = JSON.parse(responseText);

		// Map IDs to statement objects
		const similarStatements: StatementWithEvaluation[] = [];
		if (Array.isArray(parsed.similarIds)) {
			for (const id of parsed.similarIds) {
				const statement = otherStatements.find((s) => s.statementId === id);
				if (statement) {
					similarStatements.push(mapStatementToWithEvaluation(statement));
				}
			}
		}

		logger.info(`Found ${similarStatements.length} similar statements`);

		return {
			similarStatements,
			suggestedTitle: parsed.mergedTitle || undefined,
			suggestedDescription: parsed.mergedDesc || undefined,
		};
	} catch (error) {
		logger.error('Error in findSimilarAndGenerateSuggestion:', error);

		return { similarStatements: [] };
	}
}

/**
 * Find statements similar to the target statement for integration
 * @deprecated Use findSimilarAndGenerateSuggestion for better performance
 */
export async function findSimilarToStatement(
	targetStatement: Statement,
	allStatements: Statement[],
	questionContext: string,
): Promise<StatementWithEvaluation[]> {
	const result = await findSimilarAndGenerateSuggestion(
		targetStatement,
		allStatements,
		questionContext,
	);

	return result.similarStatements;
}

/**
 * Generate an integrated suggestion from multiple statements
 * Weights the content based on evaluation data (more support = more influence)
 * @param statements - Statements to integrate
 * @param questionContext - The parent question for context
 * @returns Generated title and description
 */
export async function generateIntegratedSuggestion(
	statements: StatementWithEvaluation[],
	questionContext: string,
): Promise<IntegratedSuggestionResult> {
	if (statements.length === 0) {
		throw new Error('No statements provided for integration');
	}

	if (statements.length === 1) {
		// Just return the single statement
		return {
			title: statements[0].statement,
			description: statements[0].paragraphsText || '',
		};
	}

	// Calculate total weight for normalization
	const totalEvaluators = statements.reduce((sum, s) => sum + s.numberOfEvaluators, 0);

	// Detect language from the statements
	const sampleText = statements[0].statement;
	const isHebrew = /[\u0590-\u05FF]/.test(sampleText);
	const isArabic = /[\u0600-\u06FF]/.test(sampleText);
	const languageInstruction = isHebrew
		? 'Write the output in Hebrew.'
		: isArabic
			? 'Write the output in Arabic.'
			: 'Write the output in the same language as the input suggestions.';

	// Format statements with their weights
	const statementsWithWeights = statements.map((s) => {
		const weight =
			totalEvaluators > 0
				? Math.round((s.numberOfEvaluators / totalEvaluators) * 100)
				: Math.round(100 / statements.length);

		return {
			title: s.statement,
			description: s.paragraphsText || '',
			evaluators: s.numberOfEvaluators,
			consensus: s.consensus,
			weight: weight,
		};
	});

	const prompt = `You are helping merge similar suggestions into a single comprehensive suggestion.

CONTEXT/QUESTION: "${questionContext}"

SUGGESTIONS TO MERGE (with their relative importance based on community support):
${statementsWithWeights
	.map(
		(s, i) =>
			`${i + 1}. Title: "${s.title}"
   ${s.description ? `Description: "${s.description}"` : 'No description'}
   Support: ${s.evaluators} evaluators, ${s.consensus.toFixed(2)} consensus score
   Weight: ${s.weight}% (give this much attention to this suggestion's content)`,
	)
	.join('\n\n')}

TASK: Create a single merged suggestion that:
1. Combines the key ideas from all suggestions
2. Gives more weight/attention to suggestions with higher support (higher weight %)
3. Preserves the essence of what the community found valuable
4. Is clear, concise, and well-articulated
5. Would be acceptable to supporters of all the original suggestions

${languageInstruction}

Return JSON format:
{
  "title": "Merged suggestion title (do NOT truncate - preserve the full meaning)",
  "description": "Merged description that captures the combined ideas"
}`;

	try {
		const model = await getIntegrationModel();
		const result = await model.generateContent(prompt);
		let responseText = result.response.text();

		// Strip markdown code blocks if present
		responseText = responseText
			.replace(/```json\s*/gi, '')
			.replace(/```\s*/g, '')
			.trim();

		logger.info('AI integration result:', { responseText: responseText.substring(0, 300) });

		const parsed = JSON.parse(responseText);

		if (parsed.title && typeof parsed.title === 'string') {
			return {
				title: parsed.title,
				description: parsed.description || '',
			};
		}

		// Fallback: combine titles
		logger.warn('AI returned invalid format, using fallback');

		return createFallbackIntegratedSuggestion(statements);
	} catch (error) {
		logger.error('Error generating integrated suggestion:', error);

		return createFallbackIntegratedSuggestion(statements);
	}
}

/**
 * Creates a fallback integrated suggestion when AI fails
 */
function createFallbackIntegratedSuggestion(
	statements: StatementWithEvaluation[],
): IntegratedSuggestionResult {
	// Sort by evaluators to get the most supported one first
	const sorted = [...statements].sort((a, b) => b.numberOfEvaluators - a.numberOfEvaluators);

	// Use the most supported statement as the base
	const primary = sorted[0];

	// If only one statement, return it directly
	if (statements.length === 1) {
		return {
			title: primary.statement,
			description: primary.paragraphsText || '',
		};
	}

	// Create a combined title from the top suggestions
	const isHebrew = /[\u0590-\u05FF]/.test(primary.statement);
	const combinedPrefix = isHebrew ? 'שילוב: ' : 'Combined: ';

	return {
		title:
			primary.statement.length > 80
				? primary.statement.substring(0, 77) + '...'
				: primary.statement,
		description: `${combinedPrefix}${sorted
			.slice(0, 3)
			.map((s) => s.statement)
			.join(' + ')}`,
	};
}

/**
 * Generate a SYNTHESIZED PROPOSAL from a verified-same group of source ideas.
 *
 * Distinct from `generateIntegratedSuggestion()`:
 *   - Treats the inputs as raw material for a NEW actionable solution, not
 *     paraphrases to merge into one canonical title.
 *   - Returns rich body as `paragraphs[]` (multi-section plan) plus a
 *     cached single-paragraph `description` for card previews.
 *   - Self-checks for directional conflict (e.g. "raise X" + "lower X")
 *     and refuses with a `splitProposal` rather than producing a muddy
 *     middle. Caller is expected to surface the split to the admin.
 *
 * The four-way verdict upstream is supposed to drop opposites before this
 * runs, but it isn't perfect. This is the second line of defense.
 */
/**
 * The static rubric for `generateSynthesizedProposal`, as a module constant so
 * it is byte-identical across every call — which is the whole point.
 *
 * Prompt caching reuses a common PREFIX. This block (~600 tokens) used to sit
 * AFTER the per-call question + source proposals, so the cacheable prefix
 * diverged on the first line and the rubric was never cached (measured: 26.7%
 * hit rate, 0.97 reads per cache-write — i.e. paying the cache-write premium
 * for nothing). Moving it to the FRONT, with the variable content appended
 * last, makes the rubric a stable cached prefix across all synthesis calls.
 */
const SYNTHESIS_RUBRIC = `You are synthesizing community proposals into a single actionable solution.

You will be given, at the END of this message, a QUESTION and a set of SOURCE PROPOSALS that were nominated as possibly the same idea; you must check this yourself in Stage 1. They have already been weighted by community support (higher weight = more attention).

YOUR TASK — TWO STAGES:

STAGE 1: COHERENCE CHECK — refuse in EITHER of these cases:

(a) DIRECTIONAL CONFLICT — inputs pull in fundamentally OPPOSITE directions on the same lever: "raise X" vs "lower X", "expand Y" vs "abolish Y", "centralize Z" vs "decentralize Z".

(b) DISTINCT ACTIONS WITHIN THE SAME THEME — inputs propose DIFFERENT specific interventions that happen to address related problems, even when they don't directly conflict. Examples:
   - "exercise regularly" + "eat nutritious food" (both improve health, but they are distinct independent interventions)
   - "expand bus service" + "build dedicated bike lanes" (both improve transit, but they are distinct infrastructure choices)
   - "spend time with family" + "join community clubs" (both about social connection, but different specific actions)
   - "raise teacher salaries" + "modernize school buildings" (both improve education, but they are distinct levers)

Acceptance test before proceeding to STAGE 2: the inputs must be TRUE PARAPHRASES of the SAME specific action — same lever, same direction, same intervention. If a supporter could reasonably back one while opposing the other's INTERVENTION, the inputs are distinct ideas worth being separate proposals — refuse and let them be grouped under a topic theme instead.

FORMULATION DIFFERENCES ARE NOT GROUNDS FOR REFUSAL. Two wordings of one intervention rarely match exactly: one may name the category where the other names an instance ("traffic-calming measures near schools" vs "speed bumps and raised crossings near schools"), use adjacent granularity for the same reach ("in every district" vs "in every neighbourhood"), or draw the same boundary in different words ("school-age children" vs "minors under 18"). These are the same proposal differently phrased — merge them, and let the drawing-from rules below keep the most concrete specifics. Refuse only when the difference IS the intervention: a different lever, the opposite direction on the same lever, or a genuinely different action ("run buses more often at peak hours" vs "run night buses on weekends" are two different service changes, not two wordings of one change).

When refusing, return:
{
  "cannotSynthesize": true,
  "reason": "<one short sentence describing directional conflict OR distinct actions sharing a theme>",
  "splitProposal": [["statementId of group A members"], ["statementId of group B members"], …]
}

Bias: when in doubt, refuse. The downstream pipeline will group refused inputs under a topic label, which preserves the distinction. Merging genuinely distinct ideas erases what made each one specific.

STAGE 2: WRITE THE SYNTHESIZED PROPOSAL (only if Stage 1 passes)
Write ONE proposal in the voice of a participant, as short as the sources themselves. It is shown to other participants as a card to rate, next to proposals people wrote by hand — it must not read longer, grander, or more official than theirs. Propose what should be DONE, then stop.

Drawing-from rules:
- Give more weight to higher-weight sources.
- Resolve minor specifics-disagreement by picking the most concrete option (e.g. "$50k" beats "some funding").
- Where the inputs say who does what, on what timeline, or with what success measure, carry it through explicitly. Where they do NOT say, leave it open rather than inventing one.
- NEVER WIDEN SCOPE. Keep the inputs' own terms for WHO is covered and WHAT is covered. If they say "freelancers", do not write "residents". If they name "shops and restaurants", do not add "and other establishments". If they do not say "citywide", the proposal is not citywide. Widening reads as helpful generalisation and silently changes what people are agreeing to.
- It's OK to add cohesion words and structural framing the inputs don't have. It is NOT ok to invent facts, numbers, scope, beneficiaries, or deadlines not present in any input.
- NEVER ADD COMMITMENTS. Do not introduce mechanisms, procedures, selection criteria, conditions, or obligations that no input stated. If no input said HOW something is chosen, allocated, or enforced, the merged proposal does not say it either — added machinery reads as rigour but commits supporters to things nobody asked for.
- EVERY INPUT MUST REMAIN VISIBLE. For each source proposal, a reader of your text should still be able to tell that its specific ask was made. Carry each input's concrete asks — named instruments, examples, enumerations ("equipment, staff, training") — into the body rather than abstracting them into a general phrase; an ask that survives only as an abstraction has silently disenfranchised its author. When two inputs make the same ask at different granularity, keep the more concrete wording.
- Keep the proposal acceptable to the supporters of all weighted-in inputs.
- NEVER ADD FRAMING. Do not describe the proposal's own scope ("this focuses on X, without extending to Y"), do not say how its success would be judged, and do not add constraints, timing, rationale or benefits that no input wrote. Such sentences read as substance but were authored by nobody.

Length:
- title: 5–15 words, verb-led, a complete proposal on its own.
- description: ONE sentence of at most 25 words, and only when it carries a concrete detail from an input that the title could not fit. Otherwise return "".
- paragraphs: ONLY when at least one input has a Body. Then one paragraph per distinct point those bodies make, each at most 80 words, drawn from the bodies. When no input has a body, return [].

Return JSON:
{
  "cannotSynthesize": false,
  "title": "Verb-led proposal title",
  "description": "",
  "paragraphs": []
}`;

export async function generateSynthesizedProposal(
	statements: StatementWithEvaluation[],
	questionContext: string,
	options?: {
		/** Question id — resolves the per-question model tier (premium/standard). */
		parentId?: string | null;
		/** Explicit model name; wins over the tier resolved from parentId. */
		heavyModel?: string;
	},
): Promise<SynthesisGenerationResult> {
	if (statements.length === 0) {
		throw new Error('No statements provided for synthesis');
	}
	if (statements.length === 1) {
		const only = statements[0];

		return {
			cannotSynthesize: false,
			title: only.statement,
			description: only.paragraphsText?.split('\n').filter(Boolean)[0] || '',
			paragraphs: only.paragraphsText
				? only.paragraphsText.split(/\n{2,}/).filter((p) => p.trim().length > 0)
				: [],
		};
	}

	const totalEvaluators = statements.reduce((sum, s) => sum + s.numberOfEvaluators, 0);

	const sampleText = statements[0].statement;
	const isHebrew = /[֐-׿]/.test(sampleText);
	const isArabic = /[؀-ۿ]/.test(sampleText);
	const languageInstruction = isHebrew
		? 'Write the entire output (title, description, paragraphs) in Hebrew.'
		: isArabic
			? 'Write the entire output (title, description, paragraphs) in Arabic.'
			: 'Write the output in the same language as the input proposals.';

	const sourceLines = statements.map((s) => {
		const weight =
			totalEvaluators > 0
				? Math.round((s.numberOfEvaluators / totalEvaluators) * 100)
				: Math.round(100 / statements.length);

		return `[id=${s.statementId} | weight=${weight}% | n=${s.numberOfEvaluators} | consensus=${s.consensus.toFixed(2)}]
  Title: ${s.statement}
  ${s.paragraphsText ? `Body: ${s.paragraphsText.slice(0, 600)}` : '(no body)'}`;
	});

	// Static rubric FIRST (cacheable prefix), variable content LAST.
	const prompt = `${SYNTHESIS_RUBRIC}

────────────────────────────────────────
QUESTION: "${questionContext}"

The ${statements.length} SOURCE PROPOSALS to synthesize:
${sourceLines.join('\n\n')}

${languageInstruction}`;

	try {
		const heavyModel =
			options?.heavyModel ??
			(options?.parentId !== undefined ? await resolveSynthesisModel(options.parentId) : undefined);
		const model = await getIntegrationModel(heavyModel);
		const result = await model.generateContent(prompt);
		let responseText = result.response.text();
		responseText = responseText
			.replace(/```json\s*/gi, '')
			.replace(/```\s*/g, '')
			.trim();

		logger.info('synthesisProposal: AI response', {
			preview: responseText.substring(0, 300),
			groupSize: statements.length,
		});

		const parsed = JSON.parse(responseText);

		if (parsed.cannotSynthesize === true) {
			const reason =
				typeof parsed.reason === 'string' && parsed.reason.trim()
					? parsed.reason.trim()
					: 'Source proposals span incompatible solution directions.';
			const splitProposal: string[][] | undefined = Array.isArray(parsed.splitProposal)
				? parsed.splitProposal
						.filter((g: unknown): g is string[] => Array.isArray(g))
						.map((g: string[]) => g.filter((id) => typeof id === 'string'))
						.filter((g: string[]) => g.length > 0)
				: undefined;

			return { cannotSynthesize: true, reason, splitProposal };
		}

		const title =
			typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : '';
		const description = typeof parsed.description === 'string' ? parsed.description.trim() : '';
		const paragraphs: string[] = Array.isArray(parsed.paragraphs)
			? parsed.paragraphs
					.filter((p: unknown): p is string => typeof p === 'string')
					.map((p: string) => p.trim())
					.filter((p: string) => p.length > 0)
			: [];

		if (!title) {
			logger.warn('synthesisProposal: AI returned no title');

			return { cannotSynthesize: false, failed: true, reason: 'empty-title' };
		}

		return { cannotSynthesize: false, title, description, paragraphs };
	} catch (error) {
		logger.error('synthesisProposal: error', error);

		return {
			cannotSynthesize: false,
			failed: true,
			reason: error instanceof Error ? error.message : 'writer-call-failed',
		};
	}
}

/**
 * Result of generating a short topic-cluster label from a pair (or more) of
 * related-but-distinct ideas. Used by the pipeline's "topic cluster" spawn
 * path — not for synth merging.
 */
export interface TopicLabelResult {
	title: string;
	description: string;
}

/**
 * Produce a short topic-style label that names what a set of related ideas
 * share, without merging them into one proposal. Cheap by design — short
 * prompt, short output. Falls back to a truncation of the first input if
 * the LLM call or parse fails.
 */
export async function generateTopicLabel(
	inputs: Statement[],
	questionContext: string,
): Promise<TopicLabelResult> {
	if (inputs.length === 0) {
		throw new Error('No inputs provided for topic label');
	}

	const sample = inputs[0].statement;
	const isHebrew = /[֐-׿]/.test(sample);
	const isArabic = /[؀-ۿ]/.test(sample);
	// "Same language as the input" is too weak an instruction for the fast model:
	// on the accuracy benchmark, 8 of 10 topic labels for an all-English corpus
	// came back in Spanish or German ("Vivienda asequible",
	// "Kultur- und Kunstförderung"). A label in the wrong language is not just a
	// display bug — the cluster title is embedded and used as attach evidence, so
	// a translated title drifts away from the members it is supposed to represent.
	// The explicit prohibition is what stops the drift.
	const languageInstruction = isHebrew
		? 'Write the title and description in Hebrew.'
		: isArabic
			? 'Write the title and description in Arabic.'
			: 'Write the title and description in EXACTLY the same language as the ideas listed above. Do NOT translate into any other language — if the ideas are in English, the title must be in English.';

	const ideaLines = inputs
		.slice(0, 6)
		.map((s, i) => `${i + 1}. ${s.statement}`)
		.join('\n');

	// Themes are born from a single synthesis, and the first theme's title sets
	// the attractor every later filing decision is measured against. On a NARROW
	// question every answer shares the question's subject, so a label that names
	// that subject ("Leveraging research to change reality" for "how can research
	// change reality?") fits every answer and separates nothing — measured on
	// Bq-VQPMPiG7b, one such theme swallowed 61 of 114 statements and 26 of the
	// human coder's 36 clusters. The prompt forbids it, and the guard below
	// checks, because a prohibition alone is not something the fast model
	// reliably honours.
	const first = await requestTopicLabel({ ideaLines, questionContext, languageInstruction });
	if (!first) return topicLabelFallback(inputs);
	if (!(await labelRestatesQuestion(first.title, questionContext))) return first;

	logger.info('generateTopicLabel: label restates the question, regenerating', {
		title: first.title.substring(0, 60),
	});
	const second = await requestTopicLabel({
		ideaLines,
		questionContext,
		languageInstruction,
		rejectedTitle: first.title,
	});
	if (second && !(await labelRestatesQuestion(second.title, questionContext))) return second;

	logger.warn('generateTopicLabel: regenerated label still restates the question, using fallback', {
		title: second?.title.substring(0, 60),
	});

	return topicLabelFallback(inputs);
}

/**
 * One label request. `rejectedTitle` is the stricter second attempt, made
 * after the guard refused the first label for restating the question.
 */
async function requestTopicLabel(input: {
	ideaLines: string;
	questionContext: string;
	languageInstruction: string;
	rejectedTitle?: string;
}): Promise<TopicLabelResult | null> {
	const { ideaLines, questionContext, languageInstruction, rejectedTitle } = input;
	const strictness = rejectedTitle
		? `\nYour previous label "${rejectedTitle}" was REJECTED because it restates the question. Be concrete this time: name the one specific lever, mechanism, actor, or domain these ideas rely on, in words that do not appear in the question.\n`
		: '';

	const prompt = `You are naming a topic that groups related but distinct community ideas.

QUESTION: "${questionContext}"

RELATED IDEAS (different specifics, same general topic):
${ideaLines}

TASK: Produce a SHORT topic label (3–6 words) describing what these ideas have in common at the topic level — not a merged proposal. Examples of good labels: "Public transit improvements", "Park & green space", "Bike lane expansion". Avoid verb-led action phrasing; this is a category, not a plan.

Every idea here is an answer to the QUESTION, so the question's own subject is NOT what they have in common — every other answer shares it too. Name the SPECIFIC sub-area that separates these ideas from other answers to the same question: the lever, mechanism, actor, or domain they rely on (for example funding, partnerships, education, data access). NEVER restate, paraphrase, or generalise the question; a label that could head almost every answer is wrong.
${strictness}
Also give a one-sentence description (≤ 20 words) describing the topic.

${languageInstruction}

Return JSON:
{
  "title": "3–6 word topic label",
  "description": "One-sentence topic description (≤ 20 words)"
}`;

	try {
		const model = await getIntegrationModel();
		const result = await model.generateContent(prompt);
		let responseText = result.response.text();
		responseText = responseText
			.replace(/```json\s*/gi, '')
			.replace(/```\s*/g, '')
			.trim();

		const parsed = JSON.parse(responseText);
		const title =
			typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : '';
		const description = typeof parsed.description === 'string' ? parsed.description.trim() : '';
		if (!title) return null;

		return { title, description };
	} catch (error) {
		logger.warn('generateTopicLabel: error, using fallback', {
			error: error instanceof Error ? error.message : String(error),
		});

		return null;
	}
}

/**
 * Does a theme heading merely restate the question it organises answers to?
 *
 * An LLM yes/no rather than a cosine cut: under the Hebrew 3-large space the
 * whole corpus packs into ~0.64–0.94, so any threshold between "restates" and
 * "names a sub-area" would be per-language and per-model. The fast model at
 * temperature 0 answers the question directly. Fail-OPEN: a check that errors
 * accepts the label — a theme with a mediocre title is a far cheaper error than
 * a synthesis that can never get a theme. Skipped when the context is not a
 * question (the caller falls back to the statement id).
 */
export async function labelRestatesQuestion(
	label: string,
	questionContext: string,
): Promise<boolean> {
	if (!label.trim() || !questionContext.trim() || !questionContext.includes(' ')) return false;

	const prompt = `You are checking a topic heading used to organise the answers to a question.

QUESTION: "${questionContext}"

HEADING: "${label}"

Every answer to the question will be filed under some heading, so a heading is useless if it merely restates, paraphrases, or generalises the question — for "How can we harness research to change reality?", the heading "Harnessing research for change" fits every answer and separates nothing. A useful heading names one specific sub-area (a lever, mechanism, actor, or domain) that only SOME answers share, such as "Funding for applied research" or "Researcher–practitioner partnerships".

Does this heading restate or paraphrase the question, or is it so general that it would fit almost any answer to it?

Return JSON:
{
  "restatesQuestion": true or false,
  "reason": "≤ 12 words"
}`;

	try {
		const model = getThemeAssignmentModel();
		const result = await model.generateContent(prompt);
		const responseText = result.response
			.text()
			.replace(/```json\s*/gi, '')
			.replace(/```\s*/g, '')
			.trim();
		const parsed = JSON.parse(responseText);

		return parsed.restatesQuestion === true;
	} catch (error) {
		logger.warn('labelRestatesQuestion: check failed, accepting the label', {
			error: error instanceof Error ? error.message : String(error),
		});

		return false;
	}
}

function topicLabelFallback(inputs: Statement[]): TopicLabelResult {
	const primary = inputs[0].statement;
	const isHebrew = /[֐-׿]/.test(primary);
	const prefix = isHebrew ? 'נושא: ' : 'Topic: ';
	const trimmed = primary.length > 50 ? primary.substring(0, 47) + '…' : primary;

	return {
		title: `${prefix}${trimmed}`,
		description: '',
	};
}

/**
 * Maps a Statement to StatementWithEvaluation
 */
export function mapStatementToWithEvaluation(statement: Statement): StatementWithEvaluation {
	const evaluation = statement.evaluation as StatementEvaluation | undefined;

	return {
		statementId: statement.statementId,
		statement: statement.statement,
		paragraphsText: getParagraphsText(statement.paragraphs),
		numberOfEvaluators: evaluation?.numberOfEvaluators || statement.totalEvaluators || 0,
		consensus: evaluation?.agreement ?? statement.consensus ?? 0,
		sumEvaluations: evaluation?.sumEvaluations || 0,
	};
}

export interface ThemeOption {
	id: string;
	title: string;
	description?: string;
	/**
	 * Titles of the proposals currently filed under this theme. Read by
	 * `assignToTheme` (the filing judge) — measured to be what lets it refuse an
	 * attractor heading; see that function's docstring. Ignored by
	 * `groupEquivalentThemes`, where the same evidence was measured making
	 * merges WORSE (RESULTS.md Finding 13).
	 */
	contents?: string[];
}

/** Proposals shown per theme when contents are rendered into a prompt. */
const CONTENTS_SHOWN_PER_THEME = 4;

export interface ThemeAssignmentResult {
	/** Chosen theme id, or null for "none of these — it needs a new theme". */
	themeId: string | null;
	reason: string;
}

/**
 * Decide which existing theme a proposal belongs to, or that it needs a new one.
 *
 * Why this is an LLM call and not a cosine comparison. Measured on the
 * 100-statement accuracy corpus, with the synthesis layer already solved
 * (F1 0.926, every ground-truth pair recovered), the theme layer is the whole
 * remaining gap — and it is not a tuning gap:
 *
 *   same-theme synth pairs      median cosine 0.743
 *   different-theme synth pairs median cosine 0.670
 *
 * Those bands overlap almost completely, and every cosine-shaped mechanism runs
 * into the same wall:
 *
 *   best single pairwise cut, 3-small          F1 0.480
 *   best single pairwise cut, 3-large @1536    F1 0.535
 *   global agglomerative clustering to k=10    F1 0.432
 *   the shipped greedy pipeline actually got   F1 0.388
 *
 * So the pipeline is already at ~90% of what its mechanism can reach, a better
 * embedding model buys ~0.05, and a global re-clustering sweep buys nothing at
 * all. Theme membership is a semantic judgement — "is a bus-frequency proposal
 * and a bike-lane proposal the same topic?" — that embedding distance on a
 * single-question corpus does not encode. The claim registry reached the same
 * conclusion one layer down, where an LLM codebook scored 95% against
 * embeddings' 0.5%.
 *
 * Shape of the call: the full list of live themes goes in, not a cosine-filtered
 * shortlist. There are rarely more than a few dozen per question, and filtering
 * by cosine first would reimpose the very geometry this call exists to escape.
 *
 * THIS CALL IS WHERE THEME IMPURITY ENTERS — measured, not suspected. Replaying
 * every filing decision of a certified run against its exact mid-run theme sets
 * (`analysis/themeFiling.mjs`, reconstruction certified byte-for-byte against
 * the live sweep fingerprint), the shipped titles-only prompt misfiled 28 of
 * 174 decision-samples — every one into a broad-titled attractor heading
 * ("Municipal Service Access" swallowed a library branch, in-home care and
 * business licensing; "Street and pathway safety" swallowed playgrounds and
 * shade trees). All three certified baseline runs carry 3–4 such polluted
 * headings; filing, not consolidation, is the theme layer's accuracy ceiling
 * (RESULTS.md Finding 15).
 *
 * Two measured levers, which only work TOGETHER:
 *
 *   - `contents`: the judge sees what each theme actually holds. Alone (with
 *     the old "prefer an existing topic" bias) it made misfiling WORSE, 28→37 —
 *     evidence under an eager instruction produces confident mistakes, the
 *     same shape as Finding 13 one layer up.
 *   - the when-unsure-NONE bias below. Alone (titles-only) the judge has
 *     nothing to aim its caution with and refused half of everything
 *     (15 misfiles but 90 over-NONEs, 39.7% accuracy).
 *   - Together: misfiles 28 → **17** (the survivors sit near the corpus's own
 *     ambiguity line), over-NONEs 31 → 48 — and an over-NONE is the cheap,
 *     self-healing error: it spawns a duplicate theme the consolidation sweep
 *     merges (measured 6/6 clean), while a misfile is permanent for every
 *     reader. When the shipped bias was written that sweep did not exist, so
 *     the prompt was protecting against what is now the cheap error.
 *
 * Uses the FAST model — this is a short classification, not a generation task.
 *
 * Fail-safe: on any error or unparseable answer, returns `themeId: null`, which
 * the caller treats as "no theme yet". A missing theme is a recoverable gap; a
 * wrong theme misfiles the proposal for every reader.
 */
export async function assignToTheme(input: {
	proposalTitle: string;
	proposalDescription?: string;
	themes: ThemeOption[];
	questionContext: string;
}): Promise<ThemeAssignmentResult> {
	const { proposalTitle, proposalDescription, themes, questionContext } = input;
	if (themes.length === 0) return { themeId: null, reason: 'no-existing-themes' };

	const themeLines = themes
		.map((t, i) => {
			const head = `${i + 1}. [${t.id}] ${t.title}${t.description ? ` — ${t.description}` : ''}`;
			const contents = t.contents ?? [];
			if (contents.length === 0) return head;
			const shown = contents
				.slice(0, CONTENTS_SHOWN_PER_THEME)
				.map((c) => `     - ${c}`)
				.join('\n');
			const rest =
				contents.length > CONTENTS_SHOWN_PER_THEME
					? `\n     - (+${contents.length - CONTENTS_SHOWN_PER_THEME} more)`
					: '';

			return `${head}  (${contents.length} proposal${contents.length === 1 ? '' : 's'})\n${shown}${rest}`;
		})
		.join('\n');

	const prompt = `You are filing a community proposal under the topic it belongs to.

QUESTION: "${questionContext}"

EXISTING TOPICS, each with the proposals filed under it:
${themeLines}

PROPOSAL:
${proposalTitle}${proposalDescription ? `\n${proposalDescription}` : ''}

TASK: Choose the ONE existing topic this proposal belongs under.

A topic groups proposals that address the same general area of concern, even when
they propose completely different actions. "Run buses more often" and "Add bike
lanes" are different actions but the same topic (getting around the city). Judge
by what is actually filed under a topic, not by how its title sounds — a title
is a compression of whatever arrived first, and may read broader or narrower
than the topic's real contents.

Every proposal here answers the same QUESTION, so relating to the question — or
to its subject — is never a reason to file. File the proposal under a topic only
when it shares the specific sub-area of what that topic already holds: the
domain, lever, mechanism, or actor its contents have in common and that other
answers to the question do not (for example funding, partnerships, education,
data access). If a topic's contents already span many different sub-areas it
has become a catch-all; prefer "NONE" over adding to it.

File the proposal under a topic only when it clearly belongs to the same area of
concern as what that topic already holds. When unsure, answer "NONE": a topic
created too eagerly is cheap, because a later tidy-up sweep merges duplicate
topics — but a proposal filed under the wrong topic stays there for every
reader. Do not choose a topic just because its title sounds broad enough to
cover anything.

Return JSON:
{
  "topicId": "the id in [brackets] of the chosen topic, or NONE",
  "reason": "≤ 12 words"
}`;

	try {
		const model = getThemeAssignmentModel();
		const result = await model.generateContent(prompt);
		const responseText = result.response
			.text()
			.replace(/```json\s*/gi, '')
			.replace(/```\s*/g, '')
			.trim();
		const parsed = JSON.parse(responseText);
		const raw = typeof parsed.topicId === 'string' ? parsed.topicId.trim() : '';
		const reason = typeof parsed.reason === 'string' ? parsed.reason.trim() : '';
		if (!raw || raw.toUpperCase() === 'NONE') {
			return { themeId: null, reason: reason || 'model chose NONE' };
		}
		// Only accept an id the model was actually offered — a hallucinated or
		// reformatted id must not create a dangling membership.
		const match = themes.find((t) => t.id === raw);
		if (!match) {
			logger.warn('assignToTheme: model returned an unoffered topic id', {
				returned: raw.substring(0, 60),
				offered: themes.length,
			});

			return { themeId: null, reason: 'unrecognised topic id' };
		}

		return { themeId: match.id, reason: reason || 'model choice' };
	} catch (error) {
		logger.warn('assignToTheme: error, leaving the proposal unthemed', {
			error: error instanceof Error ? error.message : String(error),
		});

		return { themeId: null, reason: 'assignment-failed' };
	}
}

/**
 * Fast-tier model for theme assignment. Cached like the integration model —
 * this runs once per placed proposal, so the construction cost matters.
 * Temperature 0: filing a proposal under a topic should be reproducible.
 */
let _themeModel: CompatGenerativeModel | null = null;

function getThemeAssignmentModel(): CompatGenerativeModel {
	if (_themeModel) return _themeModel;
	_themeModel = getGenAI().getGenerativeModel({
		model: LLM_MODEL_FAST,
		generationConfig: { responseMimeType: 'application/json', temperature: 0 },
	});

	return _themeModel;
}

export interface ThemeMergeGroup {
	/** Theme ids that name the same topic and should become one. */
	ids: string[];
	/** Short label for the merged topic. */
	title: string;
}

/**
 * Find themes that name the same topic and should be one.
 *
 * Themes are created in arrival order, so the first synthesis under a question
 * necessarily creates a theme — there is nothing yet to file it under. That is
 * correct behaviour with an unavoidable side effect: early themes are narrower
 * than they should be, named after whatever idea happened to arrive first, and
 * nothing ever revisits them. Measured on a 100-statement run: 18 themes for 10
 * true topics, ten of them holding exactly one synthesis, with narrow labels
 * like "Smaller class sizes" and "Student nutrition programs" sitting beside a
 * broad "School facility modernization" that should have absorbed both.
 *
 * One call per sweep, with the whole list in view — the judgement is about the
 * set, not about pairs, and pairwise merging would rebuild the same greedy
 * mechanism that could not do this in the first place.
 *
 * **It judges on the HEADINGS, and an attempt to give it the member proposals
 * was measured and reverted.** The reasoning for that attempt was sound and the
 * offline evidence looked strong: a heading is a compression of its first
 * proposal, so "Household recycling services" and "Air quality monitoring"
 * share no words and are visibly one topic only once you see what is filed
 * under them. Replayed over the three certified runs
 * (`analysis/themeConsolidation.mjs`) it dominated on every seed.
 *
 * The live run refuted it: seed 42 went **0.910 → 0.865**, topic F1 0.775 →
 * 0.678. It reached the right heading COUNT (10 for a true 10) by over-merging,
 * producing a "Municipal Service Access" catch-all that absorbed a piece of four
 * unrelated themes. The offline replay could not have caught this, because it
 * replayed on each run's FINAL theme set — eleven already-tidy headings — while
 * the live sweep faces nineteen half-formed ones and merges nine donors in a
 * single pass. Those are different tasks. See RESULTS.md Finding 13.
 *
 * So the extra evidence made it merge MORE, and what it needed was to merge
 * more ACCURATELY. If this is revisited, the thing to fix is the catch-all: a
 * heading that ends up spanning many topics is the failure mode, not a heading
 * that stays too narrow.
 *
 * Conservative by construction: returns only groups it is confident about, and
 * an empty list is a perfectly good answer. That matters more than it looks —
 * a merge hides the donor heading and is irreversible from a reader's point of
 * view, so an unmerged duplicate is much the cheaper error, which is precisely
 * what the reverted version got wrong.
 */
export async function groupEquivalentThemes(input: {
	themes: ThemeOption[];
	questionContext: string;
}): Promise<ThemeMergeGroup[]> {
	const { themes, questionContext } = input;
	if (themes.length < 3) return [];

	const themeLines = themes
		.map((t, i) => `${i + 1}. [${t.id}] ${t.title}${t.description ? ` — ${t.description}` : ''}`)
		.join('\n');

	const prompt = `You are tidying the topic headings of a community consultation.

QUESTION: "${questionContext}"

CURRENT TOPICS:
${themeLines}

These headings grew one at a time as ideas arrived, so some are narrower than
they should be and several may name the same area of concern.

TASK: Find groups of topics that should be ONE topic, and give each group a
heading that covers it.

Group topics that describe the same area of life or the same domain of city
activity — a narrow heading should be absorbed into a broader one that covers it
("Smaller class sizes" and "Student nutrition programs" both belong under
schools). Do NOT group topics merely because both are about the city, or because
both are broadly civic; the result must still be a heading a reader would find
useful for browsing.

Every heading here organises answers to the same QUESTION, so sharing the
question's subject is never a reason to group two headings. Group only headings
that name the same specific sub-area (domain, lever, mechanism, or actor). Never
give a merged group a heading that restates or paraphrases the question — such a
heading fits every answer and would swallow every other topic.

Leave a topic out of every group when it genuinely stands alone. Returning no
groups at all is a valid answer.

Return JSON:
{
  "groups": [
    { "ids": ["id1", "id2"], "title": "3–6 word heading for the merged topic" }
  ]
}`;

	try {
		const model = getThemeAssignmentModel();
		const result = await model.generateContent(prompt);
		const responseText = result.response
			.text()
			.replace(/```json\s*/gi, '')
			.replace(/```\s*/g, '')
			.trim();
		const parsed = JSON.parse(responseText);
		if (!Array.isArray(parsed.groups)) return [];

		const known = new Set(themes.map((t) => t.id));
		const claimed = new Set<string>();
		const groups: ThemeMergeGroup[] = [];
		for (const raw of parsed.groups) {
			if (!raw || !Array.isArray(raw.ids)) continue;
			// Only ids that were offered, and no theme in two groups — either would
			// produce a merge that destroys membership.
			const ids = raw.ids.filter(
				(id: unknown): id is string => typeof id === 'string' && known.has(id) && !claimed.has(id),
			);
			if (ids.length < 2) continue;
			ids.forEach((id: string) => claimed.add(id));
			const title =
				typeof raw.title === 'string' && raw.title.trim()
					? raw.title.trim()
					: (themes.find((t) => t.id === ids[0])?.title ?? '');
			if (!title) continue;
			groups.push({ ids, title });
		}

		return groups;
	} catch (error) {
		logger.warn('groupEquivalentThemes: error, leaving themes as they are', {
			error: error instanceof Error ? error.message : String(error),
		});

		return [];
	}
}

export interface ThemeSplitMember {
	id: string;
	title: string;
}

export interface ThemeSubTopic {
	title: string;
	description: string;
	/** Ids of the members (as offered) that move into this sub-topic. */
	memberIds: string[];
}

/** How many sub-topics one split may produce; a floor of two is what makes it a split. */
export const MIN_SUB_TOPICS = 2;
export const MAX_SUB_TOPICS = 6;

/**
 * Propose how to divide one oversized theme into sub-topics.
 *
 * The mirror of `groupEquivalentThemes`. Consolidation can only ever make the
 * theme set smaller, and on a narrow question that is the wrong direction: every
 * answer shares the question's subject, so the first theme — named for that
 * subject — is where the filing judge puts most of what follows, and nothing
 * revisits it. Measured on Bq-VQPMPiG7b (114 Hebrew statements, human-coded
 * into 36 clusters): one theme held 61 statements spanning 26 of the 36, and the
 * theme layer scored pairwise F1 0.19 against the coder.
 *
 * One call with the theme's full contents in view — like consolidation, this is
 * a judgement about a SET, and it is the contents that carry the structure (the
 * heading is precisely what failed to). Returns an empty list when the contents
 * genuinely form one sub-area, which is a valid answer; the caller records the
 * set as judged either way.
 *
 * Only ids that were offered survive, a member claimed twice stays with the
 * first sub-topic, and fewer than two surviving sub-topics is no split.
 */
export async function proposeThemeSplit(input: {
	theme: ThemeOption;
	members: ThemeSplitMember[];
	questionContext: string;
	/** Headings of the other live themes, so a sub-topic does not duplicate one. */
	otherThemeTitles: string[];
	/** Placed proposals under the question, for the "N of M" framing. */
	placedTotal: number;
}): Promise<ThemeSubTopic[]> {
	const { theme, members, questionContext, otherThemeTitles, placedTotal } = input;
	if (members.length < MIN_SUB_TOPICS * 2) return [];

	const sample = members[0].title;
	const isHebrew = /[֐-׿]/.test(sample);
	const isArabic = /[؀-ۿ]/.test(sample);
	const languageInstruction = isHebrew
		? 'Write every title and description in Hebrew.'
		: isArabic
			? 'Write every title and description in Arabic.'
			: 'Write every title and description in EXACTLY the same language as the proposals. Do NOT translate.';

	const memberLines = members.map((m, i) => `${i + 1}. [${m.id}] ${m.title}`).join('\n');
	const others =
		otherThemeTitles.length > 0
			? `\nOTHER TOPICS THAT ALREADY EXIST (do not duplicate them):\n${otherThemeTitles.map((t) => `- ${t}`).join('\n')}\n`
			: '';

	const prompt = `You are re-organising one topic heading of a community consultation. It has grown too large to browse.

QUESTION: "${questionContext}"

TOPIC: "${theme.title}"${theme.description ? ` — ${theme.description}` : ''}
It holds ${members.length} of the ${placedTotal} proposals placed so far.
${others}
PROPOSALS UNDER THIS TOPIC:
${memberLines}

TASK: Divide these proposals into ${MIN_SUB_TOPICS}–${MAX_SUB_TOPICS} sub-topics a reader would find useful for browsing. Name each sub-topic for the specific sub-area its proposals share — the domain, lever, mechanism, or actor they rely on — so that the sub-topics clearly differ from one another.

Rules:
- Every proposal here answers the same QUESTION, so "they all address the question" is not a sub-topic. Never give a sub-topic a title that restates or paraphrases the question or the current topic heading.
- Each sub-topic should hold at least 2 proposals. Place each proposal in exactly one sub-topic. Leave a proposal out only if it genuinely fits none.
- If the proposals really form ONE coherent sub-area that cannot be usefully divided, return an empty list.

${languageInstruction}

Return JSON:
{
  "subTopics": [
    { "title": "3–6 word heading", "description": "≤ 20 words", "memberIds": ["id", "id"] }
  ]
}`;

	try {
		const model = getThemeAssignmentModel();
		const result = await model.generateContent(prompt);
		const responseText = result.response
			.text()
			.replace(/```json\s*/gi, '')
			.replace(/```\s*/g, '')
			.trim();
		const parsed = JSON.parse(responseText);
		if (!Array.isArray(parsed.subTopics)) return [];

		const known = new Set(members.map((m) => m.id));
		const claimed = new Set<string>();
		const subTopics: ThemeSubTopic[] = [];
		for (const raw of parsed.subTopics) {
			if (!raw || !Array.isArray(raw.memberIds)) continue;
			const memberIds = raw.memberIds.filter(
				(id: unknown): id is string => typeof id === 'string' && known.has(id) && !claimed.has(id),
			);
			if (memberIds.length === 0) continue;
			const title = typeof raw.title === 'string' ? raw.title.trim() : '';
			if (!title) continue;
			memberIds.forEach((id: string) => claimed.add(id));
			subTopics.push({
				title,
				description: typeof raw.description === 'string' ? raw.description.trim() : '',
				memberIds,
			});
			if (subTopics.length >= MAX_SUB_TOPICS) break;
		}

		return subTopics.length >= MIN_SUB_TOPICS ? subTopics : [];
	} catch (error) {
		logger.warn('proposeThemeSplit: error, leaving the theme as it is', {
			themeId: theme.id,
			error: error instanceof Error ? error.message : String(error),
		});

		return [];
	}
}
