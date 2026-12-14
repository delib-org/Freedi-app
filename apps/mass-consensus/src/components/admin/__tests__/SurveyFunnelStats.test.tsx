/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen } from '@testing-library/react';

jest.mock('@freedi/shared-i18n/next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import SurveyFunnelStats from '../SurveyFunnelStats';

const PARTICIPATION = {
  totalEntered: 200,
  totalParticipated: 100,
  totalNotEngaged: 100,
  totalEvaluators: 80,
  totalSolutionAdders: 60,
  totalSolutions: 300,
  totalCompleted: 50,
  totalTest: 0,
  questions: [{ questionId: 'q1', questionText: 'First', participants: 80 }],
};

describe('SurveyFunnelStats', () => {
  it('measures every percentage from everyone who entered', () => {
    render(<SurveyFunnelStats participation={PARTICIPATION} />);

    expect(screen.getByText('enteredSurvey').parentElement).toHaveTextContent('200 (100%)');
    expect(screen.getByText(/First/).parentElement).toHaveTextContent('80 (40%)');
    expect(screen.getByText('completedSurvey').parentElement).toHaveTextContent('50 (25%)');
    expect(screen.getByText('mc.participatedCount').parentElement).toHaveTextContent('100');
    expect(screen.getByText('completionRate').parentElement).toHaveTextContent('25%');
    expect(screen.queryByText('testData:')).not.toBeInTheDocument();
  });

  it('says how many test participants were left out', () => {
    render(<SurveyFunnelStats participation={{ ...PARTICIPATION, totalTest: 7 }} />);

    expect(screen.getByText('testData:').parentElement).toHaveTextContent('7');
  });
});
