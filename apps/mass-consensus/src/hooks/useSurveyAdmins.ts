'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  SurveyAccess,
  SurveyAdmin,
  SurveyAdminInvitationStatus,
  SurveyAdminRole,
  buildSurveyAccess,
} from '@freedi/shared-types';
import { authedFetch, NotAuthenticatedError } from '@/lib/api/authedFetch';
import { HttpError, httpErrorFromResponse, logError } from '@/lib/utils/errorHandling';

const NO_ACCESS_STATUSES: readonly number[] = [403, 404];

/**
 * The server answers 404 rather than 403 to someone who may not see a survey,
 * so either status means "this survey is not yours to manage".
 */
function isNoAccess(error: unknown): boolean {
  return error instanceof HttpError && NO_ACCESS_STATUSES.includes(error.status);
}

/** A pending invitation as the roster endpoint returns it (no token hash). */
export interface PendingInvitation {
  invitationId: string;
  invitedEmail: string;
  role: SurveyAdminRole;
  status: SurveyAdminInvitationStatus;
  createdAt: number;
  expiresAt: number;
}

interface RosterResponse {
  ownerId: string;
  access: SurveyAccess;
  admins: SurveyAdmin[];
  invitations: PendingInvitation[];
}

export interface UseSurveyAdminsResult {
  access: SurveyAccess | null;
  ownerId: string | null;
  admins: SurveyAdmin[];
  invitations: PendingInvitation[];
  isLoading: boolean;
  error: string | null;
  /** The signed-in user is neither the owner nor an admin of this survey */
  hasNoAccess: boolean;
  refresh: () => Promise<void>;
}

/**
 * Load a survey's admin roster and the caller's own access level.
 *
 * Access is deliberately `null` until the request resolves so callers render
 * read-only affordances rather than briefly offering controls the user may not
 * be allowed to use.
 */
export function useSurveyAdmins(surveyId: string): UseSurveyAdminsResult {
  const [access, setAccess] = useState<SurveyAccess | null>(null);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [admins, setAdmins] = useState<SurveyAdmin[]>([]);
  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasNoAccess, setHasNoAccess] = useState(false);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await authedFetch(`/api/surveys/${surveyId}/admins`);

      if (!response.ok) {
        throw await httpErrorFromResponse(response, 'Failed to load survey admins');
      }

      const data = (await response.json()) as RosterResponse;

      setOwnerId(data.ownerId);
      setAccess(data.access ?? buildSurveyAccess('viewer'));
      setAdmins(data.admins ?? []);
      setInvitations(data.invitations ?? []);
      setHasNoAccess(false);
    } catch (err) {
      // Opening a shared admin link without being an admin is an ordinary
      // visit, not a failure: show it on screen, do not report it.
      if (isNoAccess(err)) {
        console.info('[useSurveyAdmins.refresh] No admin access to survey:', surveyId);
        setAccess(null);
        setHasNoAccess(true);

        return;
      }

      if (!(err instanceof NotAuthenticatedError)) {
        logError(err, {
          operation: 'useSurveyAdmins.refresh',
          metadata: { surveyId },
        });
      }

      setError(err instanceof Error ? err.message : 'Failed to load survey admins');
    } finally {
      setIsLoading(false);
    }
  }, [surveyId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { access, ownerId, admins, invitations, isLoading, error, hasNoAccess, refresh };
}
