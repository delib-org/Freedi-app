/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen } from '@testing-library/react';

jest.mock('@freedi/shared-i18n/next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    tWithParams: (key: string, params: Record<string, string | number>) =>
      key.replace(/\{\{(\w+)\}\}/g, (_: string, name: string) => String(params[name])),
    currentLanguage: 'en',
  }),
}));
// Stable across renders: the component refetches whenever these change.
const mockRouter = { push: jest.fn() };
const mockAuth = { refreshToken: () => Promise.resolve('token') };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('@/components/auth/AuthProvider', () => ({ useAuth: () => mockAuth }));
jest.mock('../ExportModal', () => () => null);
jest.mock('../SurveyFunnelStats', () => () => null);
jest.mock('../TopAgreementsPanel', () => () => null);

const mockAuthedFetch = jest.fn();
jest.mock('@/lib/api/authedFetch', () => ({
  authedFetch: (...args: unknown[]) => mockAuthedFetch(...args),
}));

import SurveyResults from '../SurveyResults';
import type { Survey } from '@/types/survey';

const NOTE = '1 people ticked more than one answer, so the bars add up to more than 2 people and more than 100%.';

function demographic(type: string) {
  return {
    multiAnswerCount: type === 'checkbox' ? 1 : undefined,
    userQuestionId: `q-${type}`,
    question: `Question ${type}`,
    type,
    totalResponses: 2,
    optionCounts: [
      { option: 'A', count: 2 },
      { option: 'B', count: 1 },
    ],
  };
}

function respondWith(types: string[]) {
  mockAuthedFetch.mockImplementation((url: string) =>
    Promise.resolve(
      url.endsWith('/results')
        ? {
            ok: true,
            json: () =>
              Promise.resolve({
                questions: [],
                demographics: types.map(demographic),
                evaluatorDemographics: [],
              }),
          }
        : { ok: false, json: () => Promise.resolve({}) }
    )
  );
}

const SURVEY = { surveyId: 's1' } as Survey;

describe('SurveyResults demographic people counts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('explains overlapping percentages under a question with several answers', async () => {
    respondWith(['checkbox']);
    render(<SurveyResults survey={SURVEY} />);

    expect(await screen.findByText(NOTE)).toBeInTheDocument();
    expect(screen.getByText('2 people answered')).toBeInTheDocument();
    expect(screen.getByText('2 (100%)')).toBeInTheDocument();
    expect(screen.getByText('1 (50%)')).toBeInTheDocument();
  });

  it('leaves single-answer questions without the note', async () => {
    respondWith(['radio']);
    render(<SurveyResults survey={SURVEY} />);

    expect(await screen.findByText('Question radio')).toBeInTheDocument();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });
});
