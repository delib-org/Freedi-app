import { NextRequest, NextResponse } from 'next/server';
import { Collections, firstDocumentOf, isResearchModeOn } from '@freedi/shared-types';
import { denyWithoutDocumentAccess, getParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { refuse, respond, STATUS } from '@/lib/researchMode/access';
import { readFamily, type FamilyDocument } from '@/lib/researchMode/family';
import { describeFamily } from '@/lib/researchMode/familyView';

/** The documents directly under a question are few: a family, and maybe the main app's options. */
const MAX_CHILDREN = 200;

/** GET: the documents that answer this question, for the list. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ questionId: string }> }
): Promise<NextResponse> {
  return respond('researchApi.readQuestionDocuments', async () => {
    const { questionId } = await params;
    if (!questionId || questionId.includes('/')) return refuse(STATUS.NOT_FOUND, 'Not found');
    const db = getFirestoreAdmin();
    const children = await db
      .collection(Collections.statements)
      .where('parentId', '==', questionId)
      .limit(MAX_CHILDREN)
      .get();
    const first = children.docs
      .map((doc) => doc.data() as FamilyDocument)
      .find((child) => child.researchFirstDocumentId !== undefined || isResearchModeOn(child.signSettings));
    const family = first ? await readFamily(db, firstDocumentOf(first)) : undefined;
    if (!family || family.question?.statementId !== questionId) return refuse(STATUS.NOT_FOUND, 'Not found');

    const identity = await getParticipantIdentity(request);
    const denied = await denyWithoutDocumentAccess(db, family.root.statementId, identity, family.root);
    if (denied) return denied;

    return NextResponse.json(await describeFamily(db, family, identity));
  });
}
