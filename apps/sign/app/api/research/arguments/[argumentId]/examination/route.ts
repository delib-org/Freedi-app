import { NextRequest, NextResponse } from 'next/server';
import { Collections, isResearchArgument, ResearchExamination } from '@freedi/shared-types';
import {
  openForWriting,
  Refusal,
  refuse,
  respond,
  ResearchWriter,
  STATUS,
} from '@/lib/researchMode/access';
import { checkNotReplaced, readBody, readLive } from '@/lib/researchMode/arguments';
import { queueJob } from '@/lib/researchMode/jobs';

interface RouteContext {
  params: Promise<{ argumentId: string }>;
}

const VOTE = { endorse: 1, reject: -1, cannotJudge: 0 } as const;

function readVote(value: unknown): number {
  if (value === 'endorse' || value === 'reject' || value === 'cannotJudge') return VOTE[value];
  throw new Refusal(STATUS.BAD_REQUEST, 'Choose endorse, reject or cannotJudge');
}

async function openExamination(
  request: NextRequest,
  argumentId: string
): Promise<ResearchWriter | NextResponse> {
  const writer = await openForWriting(request, argumentId);
  if (writer instanceof NextResponse) return writer;
  if (!isResearchArgument(writer.place.node)) return refuse(STATUS.NOT_FOUND, 'Not found');

  return writer.place.node.creatorId === writer.identity.uid
    ? refuse(STATUS.FORBIDDEN, 'You cannot examine your own argument')
    : writer;
}

function voteRef({ db, identity }: ResearchWriter, argumentId: string) {
  return db.collection(Collections.researchExaminations).doc(`${identity.uid}--${argumentId}`);
}

/** POST { vote: 'endorse' | 'reject' | 'cannotJudge' }: say whether the argument is valid. */
export async function POST(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  return respond('researchApi.examine', async () => {
    const { argumentId } = await params;
    const writer = await openExamination(request, argumentId);
    if (writer instanceof NextResponse) return writer;

    const { db, place, identity } = writer;
    const evaluation = readVote((await readBody(request)).vote);
    const ref = voteRef(writer, argumentId);

    await db.runTransaction(async (transaction) => {
      await readLive(transaction, db, argumentId);
      await checkNotReplaced(transaction, db, place);
      const examination: ResearchExamination = {
        examinationId: ref.id,
        statementId: argumentId,
        documentId: place.documentId,
        evaluatorId: identity.uid,
        evaluation,
        updatedAt: Date.now(),
      };
      transaction.set(ref, examination);
      queueJob(transaction, db, 'wording', place.wording.statementId);
    });

    return NextResponse.json({ success: true });
  });
}

/** DELETE: withdraw it. */
export async function DELETE(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  return respond('researchApi.withdrawExamination', async () => {
    const { argumentId } = await params;
    const writer = await openExamination(request, argumentId);
    if (writer instanceof NextResponse) return writer;

    const { db, place } = writer;
    await db.runTransaction(async (transaction) => {
      transaction.delete(voteRef(writer, argumentId));
      queueJob(transaction, db, 'wording', place.wording.statementId);
    });

    return NextResponse.json({ success: true });
  });
}
