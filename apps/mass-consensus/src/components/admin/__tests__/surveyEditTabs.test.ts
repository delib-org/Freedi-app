import { parseSurveyEditTab, surveyResultsPath } from '../surveyEditTabs';

describe('surveyEditTabs', () => {
  it('opens the tab a link names', () => {
    expect(parseSurveyEditTab('results')).toBe('results');
  });

  it('falls back to share for a missing, unknown, repeated or edit-only tab', () => {
    expect(parseSurveyEditTab(undefined)).toBe('share');
    expect(parseSurveyEditTab('nope')).toBe('share');
    expect(parseSurveyEditTab(['results', 'admins'])).toBe('share');
    expect(parseSurveyEditTab('edit')).toBe('share');
  });

  it('builds a results link the page reads back as the results tab', () => {
    const query = surveyResultsPath('s1').split('?')[1];

    expect(parseSurveyEditTab(new URLSearchParams(query).get('tab') ?? undefined)).toBe('results');
  });
});
