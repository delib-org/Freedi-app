import { NextRequest, NextResponse } from 'next/server';
import { respond } from '@/lib/researchMode/access';
import { placeOfDocument } from '@/lib/researchMode/arguments';
import { openFamilyForWriting } from '@/lib/researchMode/family';
import { deleteDraft, publishDraft } from '@/lib/researchMode/familyWrites';
import { notifyFollowers } from '@/lib/researchMode/notify';

type Context = { params: Promise<{ documentId: string }> };

/** POST: publish my draft. */
export async function POST(request: NextRequest, { params }: Context): Promise<NextResponse> {
  return respond('researchApi.publishDocument', async () => {
    const { documentId } = await params;
    const writer = await openFamilyForWriting(request, documentId);
    if (writer instanceof NextResponse) return writer;

    const { db, family, identity } = writer;
    const published = await publishDraft(db, family, documentId, identity);
    await notifyFollowers(db, placeOfDocument(family.root, family.root.statementId), published);

    return NextResponse.json({ success: true, documentId });
  });
}

/** DELETE: delete my draft, with its paragraphs. */
export async function DELETE(request: NextRequest, { params }: Context): Promise<NextResponse> {
  return respond('researchApi.deleteDraftDocument', async () => {
    const { documentId } = await params;
    const writer = await openFamilyForWriting(request, documentId);
    if (writer instanceof NextResponse) return writer;

    await deleteDraft(writer.db, writer.family, documentId, writer.identity);

    return NextResponse.json({ success: true });
  });
}
