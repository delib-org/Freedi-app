import { NextRequest, NextResponse } from 'next/server';
import { carryCritiques, Collections, critiquesToCarry, EvidenceStatus, isResearchArgument, isScoredArgument, Statement, StatementType } from '@freedi/shared-types';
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
import { readAnswer, readQuestion } from '@/lib/researchMode/proposals';
import { queueJob, queueScores } from '@/lib/researchMode/jobs';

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
 * it is scored again and the old one stays in the record, hidden. With `answers`
 * (a question on it) a tested one too: the critiques it has to answer come along.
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
    // A copy stays what it repeats
    if (!isScoredArgument(place.node) || place.node.researchCarriedFrom) {
      return refuse(STATUS.CONFLICT, 'It cannot be reworded');
    }
    const body = await readBody(request);
    const text = readText(body.text);
    const dialecticType = readPolarity(body.dialecticType ?? place.node.dialecticType);
    const sourceUrl = readSourceUrl(body.sourceUrl ?? place.node.researchSourceUrl);
    const answer = readAnswer(body.answers, body.answerText);

    const edited = await db.runTransaction(async (transaction) => {
      const current = await readLive(transaction, db, argumentId);
      const parent = await readParent(transaction, db, place, current.parentId);
      await checkLimits(transaction, db, place, parent, identity.uid);
      if (answer) await readQuestion(transaction, db, answer.questionId, argumentId);
      else if (await wasTested(transaction, db, argumentId)) throw new Refusal(STATUS.CONFLICT, TESTED);

      const statements = db.collection(Collections.statements);
      const below = answer
        ? await transaction.get(
            statements
              .where('parents', 'array-contains', argumentId)
              .where('statementType', '==', StatementType.evidence)
          )
        : null;
      const created = buildArgument(parent, place, identity, text, dialecticType, sourceUrl);
      const now = Date.now();
      const originals = critiquesToCarry(argumentId, (below?.docs ?? []).map((doc) => doc.data() as Statement));
      const carriedTo = { statementId: created.statementId, parents: created.parents ?? [] };
      for (const copy of carryCritiques(originals, carriedTo, now)) {
        transaction.set(statements.doc(copy.statementId), copy);
        if (copy.evidenceStatus === EvidenceStatus.pending) queueJob(transaction, db, 'argument', copy.statementId);
      }
      transaction.set(statements.doc(created.statementId), {
        ...created,
        ...(answer && { researchAnswers: answer.questionId, researchAnswerText: answer.text }),
      });
      transaction.update(statements.doc(argumentId), {
        hide: true,
        lastUpdate: now,
        ...(answer && { researchSupersededBy: created.statementId }),
      });
      queueJob(transaction, db, 'argument', created.statementId);

      return created;
    });

    return NextResponse.json({ success: true, argumentId: edited.statementId });
  });
}

/** DELETE: the author while it is untested (a critique that came along: always), an admin at any time. Nothing is erased. */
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
      const { researchCarriedFrom, researchAnswers, researchLink } = place.node;
      // It goes with its sentence
      if (!isAdmin && researchLink && researchAnswers) throw new Refusal(STATUS.CONFLICT, TESTED);
      if (!isAdmin && !researchCarriedFrom && (await wasTested(transaction, db, argumentId))) {
        throw new Refusal(STATUS.CONFLICT, TESTED);
      }
      transaction.update(db.collection(Collections.statements).doc(argumentId), {
        hide: true,
        lastUpdate: Date.now(),
      });
      queueScores(transaction, db, place);
    });

    return NextResponse.json({ success: true });
  });
}
