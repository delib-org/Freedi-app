import type { ResearchPlace, Statement } from '@freedi/shared-types';
import type { ParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getAnonymousDisplayName } from '@/lib/utils/user';

/** Researchers are anonymous by default; the document's other identity settings do not change that. */
export function hidesNames(document: Statement): boolean {
  const { signSettings } = document as { signSettings?: { researchShowNames?: boolean } };

  return signSettings?.researchShowNames !== true;
}

/** Statements can be read without this API, so a hidden name is not stored on one. */
export function storedName(place: ResearchPlace, identity: Pick<ParticipantIdentity, 'uid' | 'displayName'>): string {
  const name = hidesNames(place.document) ? null : identity.displayName;

  return name ?? getAnonymousDisplayName(identity.uid);
}
