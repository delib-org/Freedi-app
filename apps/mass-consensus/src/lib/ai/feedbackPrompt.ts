/**
 * The prompt for a participant's personal AI feedback on their own solutions.
 *
 * It is read by the participant, so it follows the same facts and wording
 * rules as every AI summary of a group (groupFacts in shared-types): each
 * solution shows how many people rated it and their average rating, the
 * ranking score stays internal, and "the community" is only spoken for as far
 * as the number of raters and the declared group size allow.
 *
 * Pure: no I/O.
 */
import {
  buildGroupFacts,
  countRaters,
  describeAnswerRating,
  renderAgreementRules,
  renderGroupFacts,
} from '@freedi/shared-types';
import type { AnswerRating, GroupFacts, Statement } from '@freedi/shared-types';

/** The slice of a solution statement the feedback prompt reads. */
export type FeedbackSolution = Pick<Statement, 'statement' | 'consensus' | 'evaluation'>;

export interface FeedbackPromptInput {
  question: Pick<Statement, 'statement' | 'evaluation'>;
  /** The question's body text, when it has one. */
  questionContext?: string;
  userSolutions: FeedbackSolution[];
  topSolutions: FeedbackSolution[];
  /** N a human declared on the question or its top group; absent when none. */
  declaredPopulation?: number;
}

/** Results rank by `evaluation.agreement`, with `consensus` for legacy data. */
function ratingOf(solution: FeedbackSolution): AnswerRating {
  return {
    consensus: solution.evaluation?.agreement ?? solution.consensus ?? 0,
    averageEvaluation: solution.evaluation?.averageEvaluation ?? 0,
    numberOfEvaluators: solution.evaluation?.numberOfEvaluators ?? 0,
  };
}

export function feedbackGroupOf(input: FeedbackPromptInput): GroupFacts {
  const rated = [...input.userSolutions, ...input.topSolutions].map(ratingOf);

  return buildGroupFacts({
    raters: countRaters(input.question.evaluation?.asParentTotalEvaluators, rated),
    declaredPopulation: input.declaredPopulation,
  });
}

function solutionLines(solutions: FeedbackSolution[]): string {
  return solutions
    .map(
      (solution, index) =>
        `${index + 1}. "${solution.statement}" (${describeAnswerRating(ratingOf(solution))})`
    )
    .join('\n');
}

export function buildFeedbackPrompt(input: FeedbackPromptInput): string {
  const group = feedbackGroupOf(input);

  return `
You are an expert facilitator helping people improve their solutions to community questions.

Question: "${input.question.statement}"
${input.questionContext ? `Context: "${input.questionContext}"` : ''}

${renderGroupFacts(group)}

The user submitted these solutions:
${solutionLines(input.userSolutions)}

Here are the solutions that were rated highest:
${solutionLines(input.topSolutions)}

Provide a concise, constructive feedback summary (max 3 paragraphs) with 2-3 actionable tips for improving their solutions. Focus on:
1. What makes the top solutions successful (patterns, language, approach)
2. Specific ways the user can improve their solutions
3. Concrete examples of better phrasing or framing

Be encouraging and specific. Avoid generic advice.

${renderAgreementRules(group)}
`;
}
