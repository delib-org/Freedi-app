import { NextRequest, NextResponse } from 'next/server';
import { Collections } from '@freedi/shared-types';
import { openForWriting, refuse, respond, STATUS } from '@/lib/researchMode/access';
import {
  buildArgument,
  checkLimits,
  readBody,
  readParent,
  readPolarity,
  readSourceUrl,
  readText,
} from '@/lib/researchMode/arguments';
import { queueJob } from '@/lib/researchMode/jobs';
import { notifyFollowers } from '@/lib/researchMode/notify';

/** POST: add an argument { parentId, text, dialecticType, sourceUrl? } to a wording or an argument. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  return respond('researchApi.createArgument', async () => {
    const body = await readBody(request);
    const parentId = body.parentId;
    if (typeof parentId !== 'string' || !parentId || parentId.includes('/')) {
      return refuse(STATUS.NOT_FOUND, 'Not found');
    }

    const writer = await openForWriting(request, parentId);
    if (writer instanceof NextResponse) return writer;

    const { db, place, identity } = writer;
    const text = readText(body.text);
    const dialecticType = readPolarity(body.dialecticType);
    const sourceUrl = readSourceUrl(body.sourceUrl);

    const argument = await db.runTransaction(async (transaction) => {
      const parent = await readParent(transaction, db, place, parentId);
      await checkLimits(transaction, db, place, parent, identity.uid);
      const created = buildArgument(parent, place, identity, text, dialecticType, sourceUrl);
      transaction.set(db.collection(Collections.statements).doc(created.statementId), created);
      queueJob(transaction, db, 'argument', created.statementId);

      return created;
    });

    await notifyFollowers(db, place, argument);

    return NextResponse.json({ success: true, argumentId: argument.statementId });
  });
}
