import { buildFeedbackPrompt, feedbackGroupOf, FeedbackSolution } from '../feedbackPrompt';

function solution(
  statement: string,
  rating: { agreement?: number; consensus?: number; average: number; raters: number }
): FeedbackSolution {
  return {
    statement,
    consensus: rating.consensus ?? 0,
    evaluation: {
      agreement: rating.agreement,
      averageEvaluation: rating.average,
      numberOfEvaluators: rating.raters,
    },
  } as FeedbackSolution;
}

const mine = solution('Plant trees', { agreement: 0.1, average: 0.2, raters: 4 });
const top = solution('Open the park', { agreement: 0.33, average: 1, raters: 5 });

describe('feedbackPrompt', () => {
  describe('feedbackGroupOf', () => {
    it('uses the question counter of distinct raters', () => {
      const group = feedbackGroupOf({
        question: { statement: 'Q', evaluation: { asParentTotalEvaluators: 9 } },
        userSolutions: [mine],
        topSolutions: [top],
      } as Parameters<typeof feedbackGroupOf>[0]);
      expect(group.raters).toBe(9);
    });

    it('falls back to the most-rated solution when the counter is missing', () => {
      const group = feedbackGroupOf({
        question: { statement: 'Q' },
        userSolutions: [mine],
        topSolutions: [top],
      });
      expect(group.raters).toBe(5);
      expect(group.coverage).toBe('undefined');
    });
  });

  describe('buildFeedbackPrompt', () => {
    const prompt = buildFeedbackPrompt({
      question: { statement: 'How to improve the square?' },
      questionContext: 'The square is empty',
      userSolutions: [mine],
      topSolutions: [top],
    });

    it('shows raters and average rating per solution, the score marked internal', () => {
      expect(prompt).toContain(
        '1. "Open the park" (rated by 5 people, average rating +100 on a -100 to +100 scale (very high); internal ranking score 0.33, not for readers)'
      );
      expect(prompt).toContain('1. "Plant trees" (rated by 4 people, average rating +20');
      expect(prompt).not.toContain('Community score');
    });

    it('states who took part and that the group size is not defined', () => {
      expect(prompt).toContain('- People who rated at least one answer: 5.');
      expect(prompt).toContain('- Declared group size: NOT DEFINED.');
      expect(prompt).toContain('- This is a SMALL group');
    });

    it('carries the shared wording rules', () => {
      expect(prompt).toContain('NEVER show the internal ranking score');
      expect(prompt).toContain('Never call it "medium", "moderate" or "partial"');
      expect(prompt).toContain('Do not generalise to a wider public');
      expect(prompt).toContain('State plainly that this is a small group');
    });

    it('keeps the question and its context', () => {
      expect(prompt).toContain('Question: "How to improve the square?"');
      expect(prompt).toContain('Context: "The square is empty"');
    });

    it('leaves the context line out when the question has no body', () => {
      const bare = buildFeedbackPrompt({
        question: { statement: 'Q' },
        userSolutions: [mine],
        topSolutions: [top],
      });
      expect(bare).not.toContain('Context:');
    });

    it('speaks about a sample when the declared N is much larger than the raters', () => {
      const sampled = buildFeedbackPrompt({
        question: { statement: 'Q' },
        userSolutions: [mine],
        topSolutions: [top],
        declaredPopulation: 5000,
      });
      expect(sampled).toContain('- Declared group size: 5000 people. 5 of 5000 rated');
      expect(sampled).toContain('The 5 raters are a small sample of a population of 5000');
    });

    it('ranks legacy solutions by consensus when agreement is missing', () => {
      const legacy = buildFeedbackPrompt({
        question: { statement: 'Q' },
        userSolutions: [solution('Old idea', { consensus: 0.42, average: 0.5, raters: 12 })],
        topSolutions: [],
      });
      expect(legacy).toContain('internal ranking score 0.42');
    });
  });
});
