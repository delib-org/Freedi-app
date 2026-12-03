import { NextRequest, NextResponse } from 'next/server';
import { Collections, isResearchArgument } from '@freedi/shared-types';
import { getAnonymousDisplayName } from '@/lib/utils/user';
import {
  openForWriting,
  Refusal,
  refuse,
  respond,
  ResearchWriter,
  STATUS,
} from '@/lib/researchMode/access';
import { readBody, readLive } from '@/lib/researchMode/arguments';
import { queueJob } from '@/lib/researchMode/jobs';

interface RouteContext {
  params: Promise<{ argumentId: string }>;
}

const VOTE = { endorse: 1, reject: -1 } as const;

function readVote(value: unknown): number {
  if (value === 'endorse' || value === 'reject') return VOTE[value];
  throw new Refusal(STATUS.BAD_REQUEST, 'Choose endorse or reject');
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
  return db.collection(Collections.evaluations).doc(`${identity.uid}--${argumentId}`);
}

/** POST { vote: 'endorse' | 'reject' }: say whether the argument is valid. */
export async function POST(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  return respond('researchApi.examine', async () => {
    const { argumentId } = await params;
    const writer = await openExamination(request, argumentId);
    if (writer instanceof NextResponse) return writer;

    const { db, place, identity } = writer;
    const evaluation = readVote((await readBody(request)).vote);
    const ref = voteRef(writer, argumentId);

    await db.runTransaction(async (transaction) => {
      const argument = await readLive(transaction, db, argumentId);
      transaction.set(ref, {
        evaluationId: ref.id,
        statementId: argumentId,
        parentId: argument.parentId,
        documentId: place.documentId,
        evaluatorId: identity.uid,
        evaluation,
        updatedAt: Date.now(),
        source: 'sign',
        researchVote: true,
        evaluator: {
          uid: identity.uid,
          displayName: identity.displayName ?? getAnonymousDisplayName(identity.uid),
        },
      });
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
