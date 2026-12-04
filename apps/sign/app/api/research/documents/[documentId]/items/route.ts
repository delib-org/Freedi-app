import { NextRequest, NextResponse } from 'next/server';
import { Collections, isDocumentItem, isResearchModeOn, ResearchLink, Statement } from '@freedi/shared-types';
import { denyWithoutDocumentAccess, getParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { denyResearchWrite, Refusal, refuse, respond, STATUS } from '@/lib/researchMode/access';
import { buildDocumentItem, placeOfDocument, readBody, readText } from '@/lib/researchMode/arguments';
import { notifyFollowers } from '@/lib/researchMode/notify';

/** Per person, in one document, deleted ones included. */
const MAX_ITEMS = 60;

function readItemLink(value: unknown): ResearchLink.question | ResearchLink.note {
  if (value === ResearchLink.question || value === ResearchLink.note) return value;
  throw new Refusal(STATUS.BAD_REQUEST, 'Choose question or note');
}

/** POST { link: 'question' | 'note', text }: about the whole document. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ documentId: string }> }
): Promise<NextResponse> {
  return respond('researchApi.createDocumentItem', async () => {
    const { documentId } = await params;
    const db = getFirestoreAdmin();
    const statements = db.collection(Collections.statements);
    const document = (await statements.doc(documentId).get()).data() as
      | (Statement & { signSettings?: unknown })
      | undefined;
    if (!document || !isResearchModeOn(document.signSettings)) return refuse(STATUS.NOT_FOUND, 'Not found');

    const identity = await getParticipantIdentity(request);
    const denied =
      (await denyWithoutDocumentAccess(db, documentId, identity)) ?? (await denyResearchWrite(db, documentId, identity));
    if (denied || !identity) return denied ?? refuse(STATUS.UNAUTHORIZED, 'Sign in with Google to interact');

    const body = await readBody(request);
    const link = readItemLink(body.link);
    const item = buildDocumentItem(document, documentId, identity, readText(body.text), link);
    await db.runTransaction(async (transaction) => {
      const own = await transaction.get(
        statements.where('researchDocumentId', '==', documentId).where('creatorId', '==', identity.uid)
      );
      if (own.docs.filter((doc) => isDocumentItem(doc.data() as Statement)).length >= MAX_ITEMS) {
        throw new Refusal(STATUS.CONFLICT, 'You have too many here');
      }
      transaction.set(statements.doc(item.statementId), item);
    });
    if (link === ResearchLink.question) {
      await notifyFollowers(db, placeOfDocument(document, documentId), item);
    }

    return NextResponse.json({ success: true, itemId: item.statementId });
  });
}
