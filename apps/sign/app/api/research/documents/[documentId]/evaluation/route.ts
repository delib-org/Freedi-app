import { NextRequest, NextResponse } from 'next/server';
import { respond } from '@/lib/researchMode/access';
import { readBody } from '@/lib/researchMode/arguments';
import { openFamilyForWriting } from '@/lib/researchMode/family';
import { scaleOf } from '@/lib/researchMode/familyView';
import { evaluateDocument, readEvaluation } from '@/lib/researchMode/familyWrites';

type Context = { params: Promise<{ documentId: string }> };

/** POST { evaluation }: my evaluation of a whole document; null removes it. */
export async function POST(request: NextRequest, { params }: Context): Promise<NextResponse> {
  return respond('researchApi.evaluateDocument', async () => {
    const { documentId } = await params;
    const writer = await openFamilyForWriting(request, documentId);
    if (writer instanceof NextResponse) return writer;

    const { db, family, member, identity } = writer;
    const body = await readBody(request);
    const value = body.evaluation === null ? null : readEvaluation(body.evaluation, scaleOf(family));
    await evaluateDocument(db, member, identity, value);

    return NextResponse.json({ success: true });
  });
}
