import type { ResearchPlace, Statement } from '@freedi/shared-types';
import type { ParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getAnonymousDisplayName } from '@/lib/utils/user';
import { resolveIdentityDisplayMode } from '@/types/demographics';

/** Account names are shown only where the document says so; a missing setting hides them, as in all of Sign. */
export function hidesNames(document: Statement): boolean {
  const { signSettings } = document as {
    signSettings?: { identityDisplayMode?: string; hideUserIdentity?: boolean };
  };

  return resolveIdentityDisplayMode(signSettings ?? {}) !== 'account';
}

/** Statements can be read without this API, so a hidden name is not stored on one. */
export function storedName(place: ResearchPlace, identity: Pick<ParticipantIdentity, 'uid' | 'displayName'>): string {
  const name = hidesNames(place.document) ? null : identity.displayName;

  return name ?? getAnonymousDisplayName(identity.uid);
}
