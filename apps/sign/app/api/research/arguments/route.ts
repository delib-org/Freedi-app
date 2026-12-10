import { NextRequest, NextResponse } from 'next/server';
import { Collections, ResearchLink } from '@freedi/shared-types';
import { openForWriting, refuse, respond, STATUS } from '@/lib/researchMode/access';
import {
  buildArgument,
  buildClaim,
  checkLimits,
  checkMayAdd,
  readBody,
  readLink,
  readParent,
  readPolarity,
  readSourceUrl,
  readText,
} from '@/lib/researchMode/arguments';
import { queueJob, queueScores } from '@/lib/researchMode/jobs';
import { checkOwnOpenQuestion } from '@/lib/researchMode/proposals';
import { notifyFollowers } from '@/lib/researchMode/notify';

/**
 * POST: add an argument { parentId, text, dialecticType, sourceUrl? } to a wording,
 * an argument or a part. With `link`: a question, a premise or a consequence.
 * `fromQuestion`: the asker turns an unanswered question into this argument.
 */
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
    const link = readLink(body.link);
    const dialecticType = link ? null : readPolarity(body.dialecticType);
    const sourceUrl = readSourceUrl(body.sourceUrl);

    const argument = await db.runTransaction(async (transaction) => {
      const parent = await readParent(transaction, db, place, parentId);
      await checkLimits(transaction, db, place, parent, identity.uid);
      checkMayAdd(parent, link);
      const statements = db.collection(Collections.statements);
      const questionId = body.fromQuestion;
      if (questionId !== undefined) await checkOwnOpenQuestion(transaction, db, questionId, parentId, identity.uid);

      const created =
        link || !dialecticType
          ? buildClaim(parent, place, identity, text, link ?? ResearchLink.question)
          : buildArgument(parent, place, identity, text, dialecticType, sourceUrl);
      transaction.set(statements.doc(created.statementId), created);
      if (typeof questionId === 'string') transaction.update(statements.doc(questionId), { hide: true, lastUpdate: Date.now() });
      if (!link) queueJob(transaction, db, 'argument', created.statementId);
      else if (link !== ResearchLink.question) queueScores(transaction, db, place);

      return created;
    });

    await notifyFollowers(db, place, argument);

    return NextResponse.json({ success: true, argumentId: argument.statementId });
  });
}
