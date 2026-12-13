/**
 * @jest-environment jsdom
 */

import { renderHook, waitFor } from '@testing-library/react';
import { buildSurveyAccess } from '@freedi/shared-types';
import { useSurveyAdmins } from '../useSurveyAdmins';

const mockAuthedFetch = jest.fn();
const mockCaptureException = jest.fn();

jest.mock('@/lib/api/authedFetch', () => ({
  authedFetch: (...args: unknown[]) => mockAuthedFetch(...args),
  NotAuthenticatedError: class NotAuthenticatedError extends Error {},
}));
jest.mock('@sentry/nextjs', () => ({
  captureException: (...args: unknown[]) => mockCaptureException(...args),
}));

function failedResponse(status: number, error: string) {
  const response = { ok: false, status, url: '/api/surveys/s1/admins', json: async () => ({ error }) };

  return { ...response, clone: () => response };
}

describe('useSurveyAdmins', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([403, 404])('treats a %s as no access, without reporting it', async (status) => {
    mockAuthedFetch.mockResolvedValue(failedResponse(status, 'Survey not found'));
    const { result } = renderHook(() => useSurveyAdmins('s1'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.hasNoAccess).toBe(true);
    expect(result.current.access).toBeNull();
    expect(mockCaptureException).not.toHaveBeenCalled();
  });

  it('still reports a server failure', async () => {
    mockAuthedFetch.mockResolvedValue(failedResponse(500, 'boom'));
    const { result } = renderHook(() => useSurveyAdmins('s1'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.hasNoAccess).toBe(false);
    expect(result.current.error).toBe('boom');
    expect(mockCaptureException).toHaveBeenCalledTimes(1);
  });

  it('loads the roster for someone with access', async () => {
    mockAuthedFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ownerId: 'u1', access: buildSurveyAccess('owner'), admins: [], invitations: [] }),
    });
    const { result } = renderHook(() => useSurveyAdmins('s1'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.hasNoAccess).toBe(false);
    expect(result.current.access?.canEdit).toBe(true);
  });
});
