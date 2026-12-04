import { NextRequest, NextResponse } from 'next/server';
import { Collections, isResearchArgument } from '@freedi/shared-types';
import {
  openForWriting,
  Refusal,
  refuse,
  respond,
  ResearchWriter,
  STATUS,
} from '@/lib/researchMode/access';
import {
  buildArgument,
  checkLimits,
  readBody,
  readLive,
  readParent,
  readPolarity,
  readSourceUrl,
  readText,
  wasTested,
} from '@/lib/researchMode/arguments';
import { queueJob } from '@/lib/researchMode/jobs';

interface RouteContext {
  params: Promise<{ argumentId: string }>;
}

const TESTED = 'It was already examined or answered';

async function openArgument(
  request: NextRequest,
  argumentId: string,
  underDeleted = false
): Promise<ResearchWriter | NextResponse> {
  const writer = await openForWriting(request, argumentId, underDeleted);
  if (writer instanceof NextResponse) return writer;

  return isResearchArgument(writer.place.node) ? writer : refuse(STATUS.NOT_FOUND, 'Not found');
}

/**
 * PUT: reword an argument nobody tested yet. The new text is a new argument, so
 * it is scored again and the old one stays in the record, hidden.
 */
export async function PUT(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  return respond('researchApi.editArgument', async () => {
    const { argumentId } = await params;
    const writer = await openArgument(request, argumentId);
    if (writer instanceof NextResponse) return writer;

    const { db, place, identity } = writer;
    if (place.node.creatorId !== identity.uid) {
      return refuse(STATUS.FORBIDDEN, 'Only its author can edit an argument');
    }
    const body = await readBody(request);
    const text = readText(body.text);
    const dialecticType = readPolarity(body.dialecticType ?? place.node.dialecticType);
    const sourceUrl = readSourceUrl(body.sourceUrl ?? place.node.researchSourceUrl);

    const edited = await db.runTransaction(async (transaction) => {
      const current = await readLive(transaction, db, argumentId);
      const parent = await readParent(transaction, db, place, current.parentId);
      await checkLimits(transaction, db, place, parent, identity.uid);
      if (await wasTested(transaction, db, argumentId)) throw new Refusal(STATUS.CONFLICT, TESTED);

      const created = buildArgument(parent, place, identity, text, dialecticType, sourceUrl);
      const statements = db.collection(Collections.statements);
      transaction.set(statements.doc(created.statementId), created);
      transaction.update(statements.doc(argumentId), { hide: true, lastUpdate: Date.now() });
      queueJob(transaction, db, 'argument', created.statementId);

      return created;
    });

    return NextResponse.json({ success: true, argumentId: edited.statementId });
  });
}

/** DELETE: the author while it is untested, an admin at any time. Nothing is erased. */
export async function DELETE(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  return respond('researchApi.deleteArgument', async () => {
    const { argumentId } = await params;
    const writer = await openArgument(request, argumentId, true);
    if (writer instanceof NextResponse) return writer;

    const { db, place, identity, isAdmin } = writer;
    if (place.node.creatorId !== identity.uid && !isAdmin) {
      return refuse(STATUS.FORBIDDEN, 'Only its author or an admin can delete an argument');
    }

    await db.runTransaction(async (transaction) => {
      await readLive(transaction, db, argumentId);
      if (!isAdmin && (await wasTested(transaction, db, argumentId))) {
        throw new Refusal(STATUS.CONFLICT, TESTED);
      }
      transaction.update(db.collection(Collections.statements).doc(argumentId), {
        hide: true,
        lastUpdate: Date.now(),
      });
      queueJob(transaction, db, 'wording', place.wording.statementId);
    });

    return NextResponse.json({ success: true });
  });
}
