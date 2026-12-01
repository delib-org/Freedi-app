/**
 * Tests for settingsUtils utility functions
 */
import { SurveySettings, QuestionOverrideSettings, SuggestionMode, DisplayMode } from '@freedi/shared-types';
import {
  areSuggestionsClosed,
  getMergedSettings,
  isSurveyLevelOverride,
  resolveAllowSuggestions,
  resolveDisplayMode,
  withAllowSuggestions,
} from '../settingsUtils';

describe('settingsUtils', () => {
  // Helper to create survey settings with defaults
  const createSurveySettings = (overrides: Partial<SurveySettings> = {}): SurveySettings => ({
    allowSkipping: false,
    allowReturning: true,
    minEvaluationsPerQuestion: 3,
    showQuestionPreview: true,
    randomizeQuestions: false,
    allowParticipantsToAddSuggestions: false,
    ...overrides,
  });

  describe('getMergedSettings', () => {
    describe('allowParticipantsToAddSuggestions', () => {
      it('should be false when both survey and question settings are false/undefined', () => {
        const surveySettings = createSurveySettings({ allowParticipantsToAddSuggestions: false });
        const result = getMergedSettings(surveySettings, undefined);
        expect(result.allowParticipantsToAddSuggestions).toBe(false);
      });

      it('should follow the survey default when the question has no override', () => {
        const surveySettings = createSurveySettings({ allowParticipantsToAddSuggestions: true });
        expect(getMergedSettings(surveySettings, undefined).allowParticipantsToAddSuggestions).toBe(true);
        expect(getMergedSettings(surveySettings, {}).allowParticipantsToAddSuggestions).toBe(true);
      });

      it('should let a question turn suggestions off when the survey default is on', () => {
        const surveySettings = createSurveySettings({ allowParticipantsToAddSuggestions: true });
        const questionOverrides: QuestionOverrideSettings = {
          allowParticipantsToAddSuggestions: false,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);
        expect(result.allowParticipantsToAddSuggestions).toBe(false);
      });

      it('should be true when survey is false but question override is true', () => {
        const surveySettings = createSurveySettings({ allowParticipantsToAddSuggestions: false });
        const questionOverrides: QuestionOverrideSettings = {
          allowParticipantsToAddSuggestions: true,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);
        expect(result.allowParticipantsToAddSuggestions).toBe(true);
      });

      it('should be true when survey is undefined but question override is true', () => {
        const surveySettings = createSurveySettings({ allowParticipantsToAddSuggestions: undefined });
        const questionOverrides: QuestionOverrideSettings = {
          allowParticipantsToAddSuggestions: true,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);
        expect(result.allowParticipantsToAddSuggestions).toBe(true);
      });
    });

    describe('askUserForASolutionBeforeEvaluation', () => {
      it('should be true when question override is undefined (default behavior)', () => {
        const surveySettings = createSurveySettings({ allowParticipantsToAddSuggestions: true });
        const result = getMergedSettings(surveySettings, undefined);
        expect(result.askUserForASolutionBeforeEvaluation).toBe(true);
      });

      it('should be true when question override is true', () => {
        const surveySettings = createSurveySettings({ allowParticipantsToAddSuggestions: true });
        const questionOverrides: QuestionOverrideSettings = {
          askUserForASolutionBeforeEvaluation: true,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);
        expect(result.askUserForASolutionBeforeEvaluation).toBe(true);
      });

      it('should be false when question override is false', () => {
        const surveySettings = createSurveySettings();
        const questionOverrides: QuestionOverrideSettings = {
          askUserForASolutionBeforeEvaluation: false,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);
        expect(result.askUserForASolutionBeforeEvaluation).toBe(false);
      });
    });

    describe('allowSkipping', () => {
      it('should be false when both survey and question settings are false', () => {
        const surveySettings = createSurveySettings({ allowSkipping: false });
        const result = getMergedSettings(surveySettings, undefined);
        expect(result.allowSkipping).toBe(false);
      });

      it('should be true when survey setting is true (overrides per-question)', () => {
        const surveySettings = createSurveySettings({ allowSkipping: true });
        const questionOverrides: QuestionOverrideSettings = {
          allowSkipping: false,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);
        expect(result.allowSkipping).toBe(true);
      });

      it('should be true when survey is false but question override is true', () => {
        const surveySettings = createSurveySettings({ allowSkipping: false });
        const questionOverrides: QuestionOverrideSettings = {
          allowSkipping: true,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);
        expect(result.allowSkipping).toBe(true);
      });
    });

    describe('minEvaluationsPerQuestion', () => {
      it('should use survey default when question override is undefined', () => {
        const surveySettings = createSurveySettings({ minEvaluationsPerQuestion: 5 });
        const result = getMergedSettings(surveySettings, undefined);
        expect(result.minEvaluationsPerQuestion).toBe(5);
      });

      it('should use question override when set', () => {
        const surveySettings = createSurveySettings({ minEvaluationsPerQuestion: 5 });
        const questionOverrides: QuestionOverrideSettings = {
          minEvaluationsPerQuestion: 10,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);
        expect(result.minEvaluationsPerQuestion).toBe(10);
      });

      it('should use question override of 0 when explicitly set', () => {
        const surveySettings = createSurveySettings({ minEvaluationsPerQuestion: 5 });
        const questionOverrides: QuestionOverrideSettings = {
          minEvaluationsPerQuestion: 0,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);
        expect(result.minEvaluationsPerQuestion).toBe(0);
      });
    });

    describe('randomizeOptions', () => {
      it('should be false when question override is undefined', () => {
        const surveySettings = createSurveySettings();
        const result = getMergedSettings(surveySettings, undefined);
        expect(result.randomizeOptions).toBe(false);
      });

      it('should be true when question override is true', () => {
        const surveySettings = createSurveySettings();
        const questionOverrides: QuestionOverrideSettings = {
          randomizeOptions: true,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);
        expect(result.randomizeOptions).toBe(true);
      });

      it('should be false when question override is false', () => {
        const surveySettings = createSurveySettings();
        const questionOverrides: QuestionOverrideSettings = {
          randomizeOptions: false,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);
        expect(result.randomizeOptions).toBe(false);
      });
    });

    describe('complete merged settings', () => {
      it('should return all settings with correct types', () => {
        const surveySettings = createSurveySettings();
        const result = getMergedSettings(surveySettings, undefined);

        expect(typeof result.allowParticipantsToAddSuggestions).toBe('boolean');
        expect(typeof result.askUserForASolutionBeforeEvaluation).toBe('boolean');
        expect(typeof result.allowSkipping).toBe('boolean');
        expect(typeof result.minEvaluationsPerQuestion).toBe('number');
        expect(typeof result.randomizeOptions).toBe('boolean');
      });

      it('should merge all settings correctly', () => {
        const surveySettings = createSurveySettings({
          allowSkipping: true,
          allowParticipantsToAddSuggestions: true,
          minEvaluationsPerQuestion: 3,
        });
        const questionOverrides: QuestionOverrideSettings = {
          askUserForASolutionBeforeEvaluation: true,
          minEvaluationsPerQuestion: 7,
          randomizeOptions: true,
        };
        const result = getMergedSettings(surveySettings, questionOverrides);

        expect(result).toMatchObject({
          allowParticipantsToAddSuggestions: true,
          askUserForASolutionBeforeEvaluation: true,
          allowSkipping: true,
          minEvaluationsPerQuestion: 7,
          randomizeOptions: true,
        });
      });
    });

    describe('edge cases', () => {
      it('should handle empty question overrides object', () => {
        const surveySettings = createSurveySettings({ minEvaluationsPerQuestion: 5 });
        const questionOverrides: QuestionOverrideSettings = {};
        const result = getMergedSettings(surveySettings, questionOverrides);

        expect(result.minEvaluationsPerQuestion).toBe(5);
        expect(result.allowParticipantsToAddSuggestions).toBe(false);
      });

      it('should handle undefined question overrides', () => {
        const surveySettings = createSurveySettings();
        const result = getMergedSettings(surveySettings, undefined);

        expect(result).toBeDefined();
        expect(result.allowSkipping).toBe(false);
      });
    });
  });

  describe('displayMode', () => {
    it('follows the survey when the question has no override', () => {
      const classic = createSurveySettings({ displayMode: DisplayMode.classic });
      expect(getMergedSettings(classic, undefined).displayMode).toBe(DisplayMode.classic);
      expect(getMergedSettings(classic, {}).displayMode).toBe(DisplayMode.classic);
    });

    it('lets a question override the survey either way', () => {
      const classic = createSurveySettings({ displayMode: DisplayMode.classic });
      const swipe = createSurveySettings({ displayMode: DisplayMode.swipe });

      expect(getMergedSettings(classic, { displayMode: DisplayMode.swipe }).displayMode).toBe(
        DisplayMode.swipe
      );
      expect(getMergedSettings(swipe, { displayMode: DisplayMode.classic }).displayMode).toBe(
        DisplayMode.classic
      );
    });

    it('falls back to swipe for a survey that never stored a display mode', () => {
      const legacy = createSurveySettings();
      expect(resolveDisplayMode(legacy, undefined)).toBe(DisplayMode.swipe);
      expect(resolveDisplayMode(legacy, { displayMode: DisplayMode.classic })).toBe(DisplayMode.classic);
    });

    it('is never locked by the survey', () => {
      const classic = createSurveySettings({ displayMode: DisplayMode.classic });
      expect(isSurveyLevelOverride(classic, 'displayMode')).toBe(false);
    });
  });

  describe('suggestions turned off', () => {
    const surveyOn = createSurveySettings({ allowParticipantsToAddSuggestions: true });
    const surveyOff = createSurveySettings({ allowParticipantsToAddSuggestions: false });

    it('does not ask for a suggestion before evaluating, even by default', () => {
      const result = getMergedSettings(surveyOn, { allowParticipantsToAddSuggestions: false });
      expect(result.askUserForASolutionBeforeEvaluation).toBe(false);
    });

    it('does not ask before or after even when those were switched on explicitly', () => {
      const result = getMergedSettings(surveyOn, {
        allowParticipantsToAddSuggestions: false,
        askUserForASolutionBeforeEvaluation: true,
        askUserForASolutionAfterEvaluation: true,
      });
      expect(result.askUserForASolutionBeforeEvaluation).toBe(false);
      expect(result.askUserForASolutionAfterEvaluation).toBe(false);
    });

    it('applies to a survey that is explicitly off with no question override', () => {
      const result = getMergedSettings(surveyOff, undefined);
      expect(result.allowParticipantsToAddSuggestions).toBe(false);
      expect(result.suggestionsClosed).toBe(true);
      expect(result.askUserForASolutionBeforeEvaluation).toBe(false);
    });

    it('leaves a survey that never stored the setting asking as before', () => {
      const legacy = createSurveySettings({ allowParticipantsToAddSuggestions: undefined });
      const result = getMergedSettings(legacy, undefined);
      expect(result.allowParticipantsToAddSuggestions).toBe(false);
      expect(result.suggestionsClosed).toBe(false);
      expect(result.askUserForASolutionBeforeEvaluation).toBe(true);
      expect(areSuggestionsClosed(legacy, {})).toBe(false);
    });

    it('is not closed when the question turns suggestions back on', () => {
      expect(areSuggestionsClosed(surveyOff, { allowParticipantsToAddSuggestions: true })).toBe(false);
      expect(areSuggestionsClosed(surveyOn, undefined)).toBe(false);
      expect(areSuggestionsClosed(surveyOn, { allowParticipantsToAddSuggestions: false })).toBe(true);
    });

    it('keeps both prompts available while suggestions are on', () => {
      const result = getMergedSettings(surveyOff, {
        allowParticipantsToAddSuggestions: true,
        askUserForASolutionAfterEvaluation: true,
      });
      expect(result.askUserForASolutionBeforeEvaluation).toBe(true);
      expect(result.askUserForASolutionAfterEvaluation).toBe(true);
    });
  });

  describe('blockParticipantOptions (admin options only)', () => {
    const surveyOn = createSurveySettings({ allowParticipantsToAddSuggestions: true });

    it('beats a survey-level "allow suggestions: true"', () => {
      const merged = getMergedSettings(surveyOn, { blockParticipantOptions: true });
      expect(merged.blockParticipantOptions).toBe(true);
      expect(merged.allowParticipantsToAddSuggestions).toBe(false);
    });

    it('beats a per-question "allow suggestions: true" too', () => {
      const merged = getMergedSettings(createSurveySettings(), {
        allowParticipantsToAddSuggestions: true,
        blockParticipantOptions: true,
      });
      expect(merged.allowParticipantsToAddSuggestions).toBe(false);
    });

    it('forces both ask-for-a-suggestion prompts off, even when switched on explicitly', () => {
      const merged = getMergedSettings(surveyOn, {
        blockParticipantOptions: true,
        askUserForASolutionBeforeEvaluation: true,
        askUserForASolutionAfterEvaluation: true,
      });
      expect(merged.askUserForASolutionBeforeEvaluation).toBe(false);
      expect(merged.askUserForASolutionAfterEvaluation).toBe(false);
    });

    it('leaves everything unchanged when absent or false', () => {
      const withoutFlag = getMergedSettings(surveyOn, { askUserForASolutionAfterEvaluation: true });
      const withFalse = getMergedSettings(surveyOn, {
        askUserForASolutionAfterEvaluation: true,
        blockParticipantOptions: false,
      });

      for (const merged of [withoutFlag, withFalse]) {
        expect(merged.blockParticipantOptions).toBe(false);
        expect(merged.allowParticipantsToAddSuggestions).toBe(true);
        expect(merged.askUserForASolutionBeforeEvaluation).toBe(true);
        expect(merged.askUserForASolutionAfterEvaluation).toBe(true);
      }
    });

    it('does not count as an explicit "closed" choice (suggestionsClosed is untouched)', () => {
      const merged = getMergedSettings(surveyOn, { blockParticipantOptions: true });
      expect(merged.suggestionsClosed).toBe(false);
    });

    it('is never forced by the survey level (per-question control stays enabled)', () => {
      expect(isSurveyLevelOverride(surveyOn, 'blockParticipantOptions')).toBe(false);
      expect(isSurveyLevelOverride(surveyOn, 'adminProvidesOptions')).toBe(false);
    });
  });

  describe('withAllowSuggestions', () => {
    it('stores a choice that differs from the survey default', () => {
      const on = createSurveySettings({ allowParticipantsToAddSuggestions: true });
      expect(withAllowSuggestions(on, undefined, false)).toEqual({
        allowParticipantsToAddSuggestions: false,
      });

      const off = createSurveySettings({ allowParticipantsToAddSuggestions: false });
      expect(withAllowSuggestions(off, {}, true)).toEqual({
        allowParticipantsToAddSuggestions: true,
      });
    });

    it('drops the override when the choice matches the survey default', () => {
      const on = createSurveySettings({ allowParticipantsToAddSuggestions: true });
      const result = withAllowSuggestions(on, { allowParticipantsToAddSuggestions: false }, true);

      expect(result).toEqual({});
      expect('allowParticipantsToAddSuggestions' in result).toBe(false);
    });

    it('keeps the other per-question settings and does not mutate the input', () => {
      const on = createSurveySettings({ allowParticipantsToAddSuggestions: true });
      const before: QuestionOverrideSettings = { minEvaluationsPerQuestion: 7 };
      const result = withAllowSuggestions(on, before, false);

      expect(result).toEqual({
        minEvaluationsPerQuestion: 7,
        allowParticipantsToAddSuggestions: false,
      });
      expect(before).toEqual({ minEvaluationsPerQuestion: 7 });
    });

    it('round-trips through resolveAllowSuggestions', () => {
      for (const surveyDefault of [true, false, undefined]) {
        const survey = createSurveySettings({ allowParticipantsToAddSuggestions: surveyDefault });
        for (const choice of [true, false]) {
          const stored = withAllowSuggestions(survey, undefined, choice);
          expect(resolveAllowSuggestions(survey, stored)).toBe(choice);
        }
      }
    });
  });

  describe('isSurveyLevelOverride', () => {
    describe('allowParticipantsToAddSuggestions', () => {
      it('should return false even when the survey-level setting is true (it is only a default)', () => {
        const surveySettings = createSurveySettings({ allowParticipantsToAddSuggestions: true });
        const result = isSurveyLevelOverride(surveySettings, 'allowParticipantsToAddSuggestions');
        expect(result).toBe(false);
      });

      it('should return false when survey-level setting is false', () => {
        const surveySettings = createSurveySettings({ allowParticipantsToAddSuggestions: false });
        const result = isSurveyLevelOverride(surveySettings, 'allowParticipantsToAddSuggestions');
        expect(result).toBe(false);
      });

      it('should return false when survey-level setting is undefined', () => {
        const surveySettings = createSurveySettings({ allowParticipantsToAddSuggestions: undefined });
        const result = isSurveyLevelOverride(surveySettings, 'allowParticipantsToAddSuggestions');
        expect(result).toBe(false);
      });
    });

    describe('allowSkipping', () => {
      it('should return true when survey-level setting is true', () => {
        const surveySettings = createSurveySettings({ allowSkipping: true });
        const result = isSurveyLevelOverride(surveySettings, 'allowSkipping');
        expect(result).toBe(true);
      });

      it('should return false when survey-level setting is false', () => {
        const surveySettings = createSurveySettings({ allowSkipping: false });
        const result = isSurveyLevelOverride(surveySettings, 'allowSkipping');
        expect(result).toBe(false);
      });
    });

    describe('settings without survey-level overrides', () => {
      it('should return false for askUserForASolutionBeforeEvaluation', () => {
        const surveySettings = createSurveySettings();
        const result = isSurveyLevelOverride(surveySettings, 'askUserForASolutionBeforeEvaluation');
        expect(result).toBe(false);
      });

      it('should return false for minEvaluationsPerQuestion', () => {
        const surveySettings = createSurveySettings();
        const result = isSurveyLevelOverride(surveySettings, 'minEvaluationsPerQuestion');
        expect(result).toBe(false);
      });

      it('should return false for randomizeOptions', () => {
        const surveySettings = createSurveySettings();
        const result = isSurveyLevelOverride(surveySettings, 'randomizeOptions');
        expect(result).toBe(false);
      });
    });

    describe('edge cases', () => {
      it('should return false for unknown setting keys', () => {
        const surveySettings = createSurveySettings();
        // TypeScript would normally prevent this, but testing runtime behavior
        const result = isSurveyLevelOverride(
          surveySettings,
          'unknownSetting' as keyof QuestionOverrideSettings
        );
        expect(result).toBe(false);
      });
    });
  });

  describe('integration', () => {
    it('should correctly identify when per-question control should be disabled', () => {
      const surveySettings = createSurveySettings({
        allowSkipping: true,
        allowParticipantsToAddSuggestions: false,
      });

      // allowSkipping is true at survey level, so per-question control should be disabled
      expect(isSurveyLevelOverride(surveySettings, 'allowSkipping')).toBe(true);

      // allowParticipantsToAddSuggestions is false, so per-question control should work
      expect(isSurveyLevelOverride(surveySettings, 'allowParticipantsToAddSuggestions')).toBe(false);

      // Verify merged settings respect this
      const questionOverrides: QuestionOverrideSettings = {
        allowSkipping: false, // This should be ignored because survey-level is true
        allowParticipantsToAddSuggestions: true, // This should apply
      };

      const merged = getMergedSettings(surveySettings, questionOverrides);
      expect(merged.allowSkipping).toBe(true); // Survey override wins
      expect(merged.allowParticipantsToAddSuggestions).toBe(true); // Question override applies
    });
  });

  describe('suggestionMode', () => {
    it('falls back to restrict for surveys saved without the setting', () => {
      expect(getMergedSettings(createSurveySettings(), undefined).suggestionMode).toBe(
        SuggestionMode.restrict,
      );
    });

    it('uses the survey default when the question has no override', () => {
      const surveySettings = createSurveySettings({ suggestionMode: SuggestionMode.encourage });
      expect(getMergedSettings(surveySettings, {}).suggestionMode).toBe(SuggestionMode.encourage);
    });

    it('lets the question override the survey default', () => {
      const surveySettings = createSurveySettings({ suggestionMode: SuggestionMode.encourage });
      const merged = getMergedSettings(surveySettings, { suggestionMode: SuggestionMode.balanced });
      expect(merged.suggestionMode).toBe(SuggestionMode.balanced);
    });
  });

  describe('automatic AI handling (autoSplitMultiSuggestions / autoMergeSimilar)', () => {
    it('defaults both to off so existing surveys keep asking the participant', () => {
      const merged = getMergedSettings(createSurveySettings(), undefined);
      expect(merged.autoSplitMultiSuggestions).toBe(false);
      expect(merged.autoMergeSimilar).toBe(false);
    });

    it('uses the survey default when the question has no override', () => {
      const surveySettings = createSurveySettings({
        autoSplitMultiSuggestions: true,
        autoMergeSimilar: true,
      });
      const merged = getMergedSettings(surveySettings, {});
      expect(merged.autoSplitMultiSuggestions).toBe(true);
      expect(merged.autoMergeSimilar).toBe(true);
    });

    it('lets a question turn a feature on when the survey has it off', () => {
      const merged = getMergedSettings(createSurveySettings(), {
        autoSplitMultiSuggestions: true,
        autoMergeSimilar: true,
      });
      expect(merged.autoSplitMultiSuggestions).toBe(true);
      expect(merged.autoMergeSimilar).toBe(true);
    });

    it('lets a question turn a feature off when the survey has it on', () => {
      const surveySettings = createSurveySettings({
        autoSplitMultiSuggestions: true,
        autoMergeSimilar: true,
      });
      const merged = getMergedSettings(surveySettings, {
        autoSplitMultiSuggestions: false,
        autoMergeSimilar: false,
      });
      expect(merged.autoSplitMultiSuggestions).toBe(false);
      expect(merged.autoMergeSimilar).toBe(false);
    });

    it('resolves the two features independently', () => {
      const surveySettings = createSurveySettings({ autoMergeSimilar: true });
      const merged = getMergedSettings(surveySettings, { autoSplitMultiSuggestions: true });
      expect(merged.autoSplitMultiSuggestions).toBe(true);
      expect(merged.autoMergeSimilar).toBe(true);
    });

    it('is never forced by the survey level (per-question control stays enabled)', () => {
      const surveySettings = createSurveySettings({
        autoSplitMultiSuggestions: true,
        autoMergeSimilar: true,
      });
      expect(isSurveyLevelOverride(surveySettings, 'autoSplitMultiSuggestions')).toBe(false);
      expect(isSurveyLevelOverride(surveySettings, 'autoMergeSimilar')).toBe(false);
    });
  });

  describe('cardColorIntensity', () => {
    it('defaults to the full palette for surveys without the setting', () => {
      const merged = getMergedSettings(createSurveySettings(), undefined);
      expect(merged.cardColorIntensity).toBe(1);
    });

    it('passes the survey value through', () => {
      const merged = getMergedSettings(createSurveySettings({ cardColorIntensity: 0.3 }), undefined);
      expect(merged.cardColorIntensity).toBe(0.3);
    });

    it('keeps an explicit 0 (plain white cards)', () => {
      const merged = getMergedSettings(createSurveySettings({ cardColorIntensity: 0 }), undefined);
      expect(merged.cardColorIntensity).toBe(0);
    });
  });

  describe('soundEffects', () => {
    it('is on for surveys saved before the setting existed', () => {
      expect(getMergedSettings(createSurveySettings(), undefined).soundEffects).toBe(true);
    });

    it('is on when the admin turned it on', () => {
      const merged = getMergedSettings(createSurveySettings({ soundEffects: true }), undefined);
      expect(merged.soundEffects).toBe(true);
    });

    it('is off only when the admin turned it off', () => {
      const merged = getMergedSettings(createSurveySettings({ soundEffects: false }), undefined);
      expect(merged.soundEffects).toBe(false);
    });
  });
});
