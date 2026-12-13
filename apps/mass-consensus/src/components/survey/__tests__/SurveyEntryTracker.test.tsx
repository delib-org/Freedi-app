/**
 * @jest-environment jsdom
 */
import React from 'react';
import { act, render } from '@testing-library/react';

const mockFetch = jest.fn();
const mockAuth = { isLoading: true };

jest.mock('@/lib/firebase/participantFetch', () => ({
  participantFetch: (...args: unknown[]) => mockFetch(...args),
}));
jest.mock('@/components/auth/AuthProvider', () => ({ useAuth: () => mockAuth }));

import SurveyEntryTracker from '../SurveyEntryTracker';

describe('SurveyEntryTracker', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuth.isLoading = true;
    mockFetch.mockResolvedValue({ ok: true });
  });

  it('waits for the sign-in, then records the entry once', async () => {
    const { rerender } = render(<SurveyEntryTracker surveyId="s1" />);
    expect(mockFetch).not.toHaveBeenCalled();

    mockAuth.isLoading = false;
    await act(async () => rerender(<SurveyEntryTracker surveyId="s1" />));
    await act(async () => {
      render(<SurveyEntryTracker surveyId="s1" />);
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toBe('/api/surveys/s1/enter');
  });

  it('tries again on the next screen when the entry was refused', async () => {
    mockAuth.isLoading = false;
    mockFetch.mockResolvedValueOnce({ ok: false });

    await act(async () => {
      render(<SurveyEntryTracker surveyId="s2" />);
    });
    await act(async () => {
      render(<SurveyEntryTracker surveyId="s2" />);
    });

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
