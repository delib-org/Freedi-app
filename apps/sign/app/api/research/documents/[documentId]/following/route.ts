import { NextRequest, NextResponse } from 'next/server';
import { Collections, isResearchModeOn, Statement } from '@freedi/shared-types';
import { isValidLanguage } from '@freedi/shared-i18n';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { denyWithoutDocumentAccess, getParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { refuse, respond, STATUS } from '@/lib/researchMode/access';
import { readBody } from '@/lib/researchMode/arguments';
import { isFollowing, saveFollowing } from '@/lib/researchMode/followers';

/** PUT { frequency, language? }: how often the caller gets email about the document. */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ documentId: string }> }
): Promise<NextResponse> {
  return respond('researchApi.saveFollowing', async () => {
    const { documentId } = await params;
    const db = getFirestoreAdmin();
    const document = (await db.collection(Collections.statements).doc(documentId).get()).data() as
      | (Statement & { signSettings?: unknown })
      | undefined;
    if (!document || !isResearchModeOn(document.signSettings)) return refuse(STATUS.NOT_FOUND, 'Not found');

    const identity = await getParticipantIdentity(request);
    const denied = await denyWithoutDocumentAccess(db, documentId, identity);
    if (denied) return denied;
    if (!identity?.verified || identity.isAnonymous) {
      return refuse(STATUS.UNAUTHORIZED, 'Sign in with Google to interact');
    }
    if (await isUserBlocked(db, documentId, identity.uid)) {
      return refuse(STATUS.FORBIDDEN, 'You are not permitted to contribute to this document');
    }

    const { frequency, language } = await readBody(request);
    if (!isFollowing(frequency)) return refuse(STATUS.BAD_REQUEST, 'Choose instant, daily or none');
    await saveFollowing(db, documentId, identity.uid, {
      frequency,
      ...(typeof language === 'string' && isValidLanguage(language) && { language }),
    });

    return NextResponse.json({ success: true });
  });
}
