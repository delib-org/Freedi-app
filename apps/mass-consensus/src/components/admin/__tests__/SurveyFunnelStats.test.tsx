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

  it.each([
    ['before the questions', 0, ['enteredSurvey', 'Filled in personal details', 'Q1: First']],
    ['after the questions', -1, ['enteredSurvey', 'Q1: First', 'Filled in personal details']],
  ])('shows the personal details stage %s', (_place, position, firstLabels) => {
    render(
      <SurveyFunnelStats
        participation={{ ...PARTICIPATION, details: { participants: 120, position } }}
      />
    );

    expect(screen.getByText('Filled in personal details').parentElement).toHaveTextContent(
      '120 (60%)'
    );
    const labels = screen
      .getAllByText(/^(enteredSurvey|Filled in personal details|Q1: First)$/)
      .map((label) => label.textContent);
    expect(labels).toEqual(firstLabels);
  });

  it('has no personal details stage when the survey has no details page', () => {
    render(<SurveyFunnelStats participation={PARTICIPATION} />);

    expect(screen.queryByText('Filled in personal details')).not.toBeInTheDocument();
  });

  it('says how many test participants were left out', () => {
    render(<SurveyFunnelStats participation={{ ...PARTICIPATION, totalTest: 7 }} />);

    expect(screen.getByText('testData:').parentElement).toHaveTextContent('7');
  });
});
