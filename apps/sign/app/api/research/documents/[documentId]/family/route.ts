import { NextRequest, NextResponse } from 'next/server';
import { denyWithoutDocumentAccess, getParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { refuse, respond, STATUS } from '@/lib/researchMode/access';
import { readBody } from '@/lib/researchMode/arguments';
import { openFamilyForWriting, readFamily } from '@/lib/researchMode/family';
import { describeFamily } from '@/lib/researchMode/familyView';
import { readStart, readTitle, suggestDocument } from '@/lib/researchMode/familyWrites';

type Context = { params: Promise<{ documentId: string }> };

/** GET: the question this document answers, and the documents the caller may open. */
export async function GET(request: NextRequest, { params }: Context): Promise<NextResponse> {
  return respond('researchApi.readFamily', async () => {
    const { documentId } = await params;
    if (!documentId || documentId.includes('/')) return refuse(STATUS.NOT_FOUND, 'Not found');
    const db = getFirestoreAdmin();
    const family = await readFamily(db, documentId);
    if (!family) return refuse(STATUS.NOT_FOUND, 'Not found');

    const identity = await getParticipantIdentity(request);
    const denied = await denyWithoutDocumentAccess(db, documentId, identity);
    if (denied) return denied;

    return NextResponse.json(await describeFamily(db, family, identity));
  });
}

/** POST { title, start: 'copy' | 'empty', question? }: a draft of another document. */
export async function POST(request: NextRequest, { params }: Context): Promise<NextResponse> {
  return respond('researchApi.suggestDocument', async () => {
    const { documentId } = await params;
    const writer = await openFamilyForWriting(request, documentId);
    if (writer instanceof NextResponse) return writer;

    const body = await readBody(request);
    const createdId = await suggestDocument(writer.db, writer.member, writer.identity, {
      title: readTitle(body.title),
      start: readStart(body.start),
      question: body.question,
    });

    return NextResponse.json({ success: true, documentId: createdId });
  });
}
