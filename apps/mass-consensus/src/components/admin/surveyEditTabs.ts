const SURVEY_EDIT_TABS = ['share', 'status', 'edit', 'results', 'admins'] as const;

export type SurveyEditTab = (typeof SURVEY_EDIT_TABS)[number];

/** Tabs a link may open directly. The others wait for the caller's access to load. */
const LINKABLE_TABS: readonly SurveyEditTab[] = ['share', 'results', 'admins'];

const DEFAULT_TAB: SurveyEditTab = 'share';

/** The tab named by `?tab=`, or the default when it is missing or not linkable. */
export function parseSurveyEditTab(value: string | string[] | undefined): SurveyEditTab {
  return LINKABLE_TABS.find((tab) => tab === value) ?? DEFAULT_TAB;
}

export function surveyResultsPath(surveyId: string): string {
  return `/admin/surveys/${surveyId}?tab=results`;
}
