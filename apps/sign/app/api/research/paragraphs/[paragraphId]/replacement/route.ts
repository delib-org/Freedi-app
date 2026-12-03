import { NextRequest, NextResponse } from 'next/server';
import { readBody } from '@/lib/researchMode/arguments';
import { openForReplacement, refuse, respond, STATUS } from '@/lib/researchMode/access';
import { confirmReplacement } from '@/lib/researchMode/confirmReplacement';

/** POST { wordingId }: an admin makes the wording that met the conditions the paragraph's text. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ paragraphId: string }> }
): Promise<NextResponse> {
  return respond('researchApi.confirmReplacement', async () => {
    const { paragraphId } = await params;
    const writer = await openForReplacement(request, paragraphId);
    if (writer instanceof NextResponse) return writer;

    const { wordingId } = await readBody(request);
    if (typeof wordingId !== 'string' || !wordingId || wordingId.includes('/')) {
      return refuse(STATUS.BAD_REQUEST, 'wordingId is required');
    }
    const newVersion = await confirmReplacement(writer, wordingId);

    return NextResponse.json({ success: true, newVersion });
  });
}
