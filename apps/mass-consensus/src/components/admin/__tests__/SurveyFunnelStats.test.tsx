/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen } from '@testing-library/react';

const mockFetch = jest.fn();
const mockRefreshToken = jest.fn().mockResolvedValue(true);

jest.mock('@freedi/shared-i18n/next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => ({ refreshToken: mockRefreshToken }),
}));
jest.mock('@/lib/api/authedFetch', () => ({
  authedFetch: (...args: unknown[]) => mockFetch(...args),
}));

import SurveyFunnelStats from '../SurveyFunnelStats';

describe('SurveyFunnelStats', () => {
  it('starts the funnel from everyone who entered, not only those who responded', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        enteredCount: 200,
        responseCount: 100,
        completionCount: 50,
        completionRate: 50,
        questionFunnel: [{ questionId: 'q1', questionText: 'First', usersEvaluated: 80, percentage: 40 }],
      }),
    });

    render(<SurveyFunnelStats surveyId="s1" />);

    expect((await screen.findByText('enteredSurvey')).parentElement).toHaveTextContent('200 (100%)');
    expect(screen.getByText(/First/).parentElement).toHaveTextContent('80 (40%)');
    expect(screen.getByText('completedSurvey').parentElement).toHaveTextContent('50 (25%)');
    expect(screen.getByText('50%')).toBeInTheDocument();
  });
});
