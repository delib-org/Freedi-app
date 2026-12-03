import { NextRequest, NextResponse } from 'next/server';
import { Collections, isResearchModeOn, Statement } from '@freedi/shared-types';
import { denyWithoutDocumentAccess, getParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { refuse, respond, STATUS } from '@/lib/researchMode/access';
import { readResearchDocument } from '@/lib/researchMode/readDocument';

/** GET: every wording of the document with its score and arguments. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ documentId: string }> }
): Promise<NextResponse> {
  return respond('researchApi.readDocument', async () => {
    const { documentId } = await params;
    const db = getFirestoreAdmin();
    const document = (await db.collection(Collections.statements).doc(documentId).get()).data() as
      | (Statement & { signSettings?: unknown })
      | undefined;
    if (!document || !isResearchModeOn(document.signSettings)) return refuse(STATUS.NOT_FOUND, 'Not found');

    const identity = await getParticipantIdentity(request);
    const denied = await denyWithoutDocumentAccess(db, documentId, identity);

    return denied ?? NextResponse.json(await readResearchDocument(db, document, documentId, identity));
  });
}
