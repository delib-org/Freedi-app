import type { Statement } from '@freedi/shared-types';
import type { MergedQuestionSettings } from '@/lib/utils/settingsUtils';
import type { PendingAnswerSettings } from './types';

/**
 * The admin settings that steer an answer after submit. A survey's merged
 * settings win; the question's own settings apply on the standalone page.
 */
export function resolveAnswerSettings(
  question: Statement,
  mergedSettings?: MergedQuestionSettings,
): PendingAnswerSettings {
  const own = question.statementSettings;

  return {
    autoSplitMultiSuggestions:
      mergedSettings?.autoSplitMultiSuggestions ?? own?.autoSplitMultiSuggestions ?? false,
    autoMergeSimilar: mergedSettings?.autoMergeSimilar ?? own?.autoMergeSimilar ?? false,
    minWords: own?.minResponseWords,
    suggestionMode: mergedSettings?.suggestionMode,
    // On unless the host set it to false, as in the main app.
    phrasingHelp: own?.enableAIImprovement !== false,
  };
}
