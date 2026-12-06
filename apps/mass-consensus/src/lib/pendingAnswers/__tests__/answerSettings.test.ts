import type { Statement } from '@freedi/shared-types';
import { resolveAnswerSettings } from '../answerSettings';

const question = (statementSettings?: Partial<Statement['statementSettings']>): Statement =>
  ({ statementId: 'q1', statement: 'How do we calm traffic?', statementSettings }) as Statement;

describe('resolveAnswerSettings', () => {
  it('offers phrasing help unless the host turned it off on the question', () => {
    expect(resolveAnswerSettings(question()).phrasingHelp).toBe(true);
    expect(resolveAnswerSettings(question({})).phrasingHelp).toBe(true);
    expect(resolveAnswerSettings(question({ enableAIImprovement: true })).phrasingHelp).toBe(true);
    expect(resolveAnswerSettings(question({ enableAIImprovement: false })).phrasingHelp).toBe(false);
  });

  it("reads the question's own settings on the standalone page", () => {
    const settings = resolveAnswerSettings(
      question({ autoSplitMultiSuggestions: true, autoMergeSimilar: true, minResponseWords: 5 })
    );

    expect(settings).toMatchObject({ autoSplitMultiSuggestions: true, autoMergeSimilar: true, minWords: 5 });
  });
});
