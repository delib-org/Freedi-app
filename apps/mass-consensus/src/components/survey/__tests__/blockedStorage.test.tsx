/**
 * @jest-environment jsdom
 */

import { render, screen, act } from '@testing-library/react';
import { SurveyStatus, DEFAULT_SURVEY_SETTINGS, type SurveyWithQuestions } from '@/types/survey';
import { getMergedSettings } from '@/lib/utils/settingsUtils';
import SurveyComplete from '../SurveyComplete';
import SurveyQuestionWrapper from '../SurveyQuestionWrapper';

const mockPush = jest.fn();

// Firebase Auth cannot load under jest; the token handling has its own tests.
jest.mock('@/lib/firebase/participantFetch', () => ({
  participantFetch: (input: string, init?: RequestInit) => global.fetch(input, init),
}));

jest.mock('@freedi/shared-i18n/next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    tWithParams: (key: string) => key,
    dir: 'ltr',
  }),
}));

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => ({ user: null, isLoading: false }),
}));

jest.mock('../SurveyNavigation', () => ({ __esModule: true, default: () => null }));
jest.mock('../SurveyProgress', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/shared/ResearchConsentBanner', () => ({ __esModule: true, default: () => null }));
jest.mock('../../shared/WizColAttribution', () => ({ __esModule: true, default: () => null }));
jest.mock('../ExplanationPageBody', () => ({ __esModule: true, default: () => null }));

const SURVEY: SurveyWithQuestions = {
  surveyId: 'survey-1',
  title: 'Budget',
  creatorId: 'user-1',
  questionIds: [],
  questions: [],
  settings: DEFAULT_SURVEY_SETTINGS,
  status: SurveyStatus.active,
  createdAt: 1,
  lastUpdate: 1,
};

describe('a survey in a browser that blocks storage', () => {
  beforeEach(() => {
    mockPush.mockClear();
    global.fetch = jest.fn().mockResolvedValue({ ok: false, json: () => Promise.resolve({}) });
    jest.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Access is denied for this document.', 'SecurityError');
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the question, and moves on to the next one', async () => {
    render(
      <SurveyQuestionWrapper
        survey={SURVEY}
        currentIndex={0}
        totalFlowItems={2}
        questionId="q-1"
        mergedSettings={getMergedSettings(SURVEY.settings, undefined)}
      >
        <p>The question</p>
      </SurveyQuestionWrapper>
    );
    expect(screen.getByText('The question')).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(new CustomEvent('trigger-next-question'));
    });
    expect(mockPush).toHaveBeenCalledWith('/s/survey-1/q/1');
  });

  it('shows the completion screen', async () => {
    await act(async () => {
      render(<SurveyComplete survey={SURVEY} />);
    });

    expect(screen.getByText('surveyComplete')).toBeInTheDocument();
  });
});
