/**
 * @jest-environment jsdom
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Survey } from '@/types/survey';

const mockFetch = jest.fn();

jest.mock('@freedi/shared-i18n/next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => ({ refreshToken: async () => true }),
}));
jest.mock('@/lib/api/authedFetch', () => ({
  authedFetch: (...args: unknown[]) => mockFetch(...args),
}));
jest.mock('@/lib/utils/errorHandling', () => ({
  logError: jest.fn(),
  NetworkError: class NetworkError extends Error {},
}));

import LiveSinceField from '../LiveSinceField';

const DAY = new Date(2026, 11, 10).getTime();
const survey = { surveyId: 's1' } as Survey;

function change(value: string) {
  fireEvent.change(screen.getByLabelText('Count participants from'), { target: { value } });
  fireEvent.click(screen.getByText('save'));
}

describe('LiveSinceField', () => {
  beforeEach(() => mockFetch.mockReset());

  it('saves the start of the chosen day', async () => {
    const onSaved = jest.fn();
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ ...survey, liveSince: DAY }) });
    render(<LiveSinceField survey={survey} onSaved={onSaved} />);

    change('2026-12-10');

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ ...survey, liveSince: DAY }));
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ liveSince: DAY });
  });

  it('shows the saved day and removes it when cleared', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => survey });
    render(<LiveSinceField survey={{ ...survey, liveSince: DAY }} onSaved={jest.fn()} />);

    expect(screen.getByLabelText('Count participants from')).toHaveValue('2026-12-10');
    change('');

    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ liveSince: null });
    await waitFor(() => expect(screen.getByLabelText('Count participants from')).toBeEnabled());
  });

  it('says so when saving fails', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 500 });
    render(<LiveSinceField survey={survey} onSaved={jest.fn()} />);

    change('2026-12-10');

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
  });
});
