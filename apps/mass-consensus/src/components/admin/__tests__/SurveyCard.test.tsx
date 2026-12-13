/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { Survey, SurveyStatus } from '@/types/survey';
import SurveyCard, { SurveyStats } from '../SurveyCard';

jest.mock('@freedi/shared-i18n/next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => ({ refreshToken: jest.fn() }),
}));
jest.mock('@/lib/api/authedFetch', () => ({ authedFetch: jest.fn() }));

function renderCard(survey: Partial<Survey>, stats: Partial<SurveyStats> = {}) {
  render(
    <SurveyCard
      survey={
        { surveyId: 's1', title: 'T', questionIds: [], status: SurveyStatus.active, ...survey } as Survey
      }
      stats={{ responseCount: 1, completionCount: 0, completionRate: 0, ...stats }}
      onDelete={jest.fn()}
    />
  );
}

describe('SurveyCard', () => {
  it('links straight to the results tab', () => {
    renderCard({});

    expect(screen.getByRole('link', { name: 'results' })).toHaveAttribute(
      'href',
      '/admin/surveys/s1?tab=results'
    );
  });

  it('says that test mode is on and how many responses are not counted', () => {
    renderCard({ isTestMode: true }, { testResponseCount: 163 });

    expect(screen.getByText('testMode')).toBeInTheDocument();
    expect(screen.getByText('163 testResponsesNotCounted')).toBeInTheDocument();
  });

  it('shows neither on an ordinary survey', () => {
    renderCard({});

    expect(screen.queryByText('testMode')).not.toBeInTheDocument();
    expect(screen.queryByText(/testResponsesNotCounted/)).not.toBeInTheDocument();
  });
});
