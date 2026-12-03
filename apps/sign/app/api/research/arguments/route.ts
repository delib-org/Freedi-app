import { NextRequest, NextResponse } from 'next/server';
import { Collections } from '@freedi/shared-types';
import { openForWriting, refuse, respond, STATUS } from '@/lib/researchMode/access';
import {
  buildArgument,
  checkLimits,
  readBody,
  readLive,
  readPolarity,
  readText,
} from '@/lib/researchMode/arguments';
import { queueJob } from '@/lib/researchMode/jobs';

/** POST: add an argument { parentId, text, dialecticType } to a wording or an argument. */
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

    const argument = await db.runTransaction(async (transaction) => {
      const parent = await readLive(transaction, db, parentId);
      await checkLimits(transaction, db, place, parent, identity.uid);
      const created = buildArgument(parent, place, identity, text, dialecticType);
      transaction.set(db.collection(Collections.statements).doc(created.statementId), created);
      queueJob(transaction, db, 'argument', created.statementId);

      return created;
    });

    return NextResponse.json({ success: true, argumentId: argument.statementId });
  });
}
