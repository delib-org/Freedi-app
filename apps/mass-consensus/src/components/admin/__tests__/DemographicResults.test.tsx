/**
 * @jest-environment jsdom
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('@freedi/shared-i18n/next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    tWithParams: (key: string, params: Record<string, string | number>) =>
      key.replace(/\{\{(\w+)\}\}/g, (_: string, name: string) => String(params[name])),
    currentLanguage: 'en',
  }),
}));

import DemographicResults from '../DemographicResults';

const age = (totalResponses: number) => ({
  userQuestionId: 'age',
  question: 'Age',
  type: 'text',
  totalResponses,
});

const EVERYONE = 'Everyone who filled in details';
const RATERS = 'Only those who rated';

describe('DemographicResults', () => {
  it('shows each question once, starting with everyone', () => {
    render(
      <DemographicResults
        everyone={[age(316)]}
        raters={[age(222)]}
        groupSizes={{ everyone: 316, raters: 226 }}
      />
    );

    expect(screen.getAllByText('Age')).toHaveLength(1);
    expect(screen.getByText('316 people answered')).toBeInTheDocument();
    expect(screen.getByText(EVERYONE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `${EVERYONE} (316)` })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('switches to people who rated and names them on the card', () => {
    render(
      <DemographicResults
        everyone={[age(316)]}
        raters={[age(222)]}
        groupSizes={{ everyone: 316, raters: 226 }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: `${RATERS} (226)` }));

    expect(screen.getByText('222 people answered')).toBeInTheDocument();
    expect(screen.queryByText('316 people answered')).not.toBeInTheDocument();
    expect(screen.getByText(RATERS)).toBeInTheDocument();
  });

  it('has no switch when there is only one group', () => {
    render(<DemographicResults everyone={[age(5)]} raters={[]} groupSizes={{}} />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(EVERYONE)).not.toBeInTheDocument();
  });
});
