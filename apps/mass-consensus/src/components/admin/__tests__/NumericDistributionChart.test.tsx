/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen } from '@testing-library/react';

jest.mock('@freedi/shared-i18n/next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import NumericDistributionChart from '../NumericDistributionChart';
import { computeNumericDistribution } from '@/lib/utils/numericDistribution';

describe('NumericDistributionChart', () => {
  it('shows one column per range with its count and share', () => {
    const distribution = computeNumericDistribution([14, 41, 45, 49, 85]);
    if (!distribution) throw new Error('expected a distribution');
    render(<NumericDistributionChart distribution={distribution} />);

    expect(screen.getByText('Answer distribution')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(distribution.bins.length);
    expect(screen.getByText('40–49').closest('li')).toHaveAttribute('title', '40–49: 3 (60%)');
    expect(screen.getByText('80–89').closest('li')).toHaveTextContent('1');
  });

  it('scales the tallest column to full height', () => {
    const distribution = computeNumericDistribution([1, 1, 2]);
    if (!distribution) throw new Error('expected a distribution');
    const { container } = render(<NumericDistributionChart distribution={distribution} />);
    const heights = Array.from(container.querySelectorAll('li [style]')).map(
      (el) => (el as HTMLElement).style.height
    );

    expect(heights).toEqual(['100%', '50%']);
  });
});
