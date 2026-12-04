import { NextRequest, NextResponse } from 'next/server';
import { Collections, isResearchArgument, isResearchPart, isScoredArgument, ResearchExamination, ResearchFacet, ResearchLink, Statement, StatementType } from '@freedi/shared-types';
import {
  openForWriting,
  Refusal,
  refuse,
  respond,
  ResearchWriter,
  STATUS,
} from '@/lib/researchMode/access';
import { checkNotReplaced, readBody, readLive } from '@/lib/researchMode/arguments';
import { queueScores } from '@/lib/researchMode/jobs';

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
  argumentId: string,
  facet: unknown
): Promise<ResearchWriter | NextResponse> {
  const writer = await openForWriting(request, argumentId);
  if (writer instanceof NextResponse) return writer;
  const { node } = writer.place;
  if (!isScoredArgument(node) && !isResearchPart(node)) return refuse(STATUS.NOT_FOUND, 'Not found');
  const { uid } = writer.identity;
  if (node.creatorId === uid && facet !== 'wanted') {
    return refuse(STATUS.FORBIDDEN, 'You cannot examine your own argument');
  }

  return (await isJudgeInOwnCase(writer)) ? refuse(STATUS.FORBIDDEN, 'You wrote the wording it is about') : writer;
}

/** Whoever wrote the new text does not say that it answers an old critique, or that its parts hold. */
async function isJudgeInOwnCase({ db, place, identity }: ResearchWriter): Promise<boolean> {
  const { node } = place;
  let ownIds: string[] = [];
  if (node.researchCarriedFrom) ownIds = [node.parentId];
  else if (node.researchLink === ResearchLink.premise) ownIds = node.researchPartOf ?? [];
  const texts = await Promise.all(ownIds.map((id) => db.collection(Collections.statements).doc(id).get()));

  return texts.some((snapshot) => {
    const text = snapshot.data();

    if (text?.creatorId !== identity.uid) return false;

    // The original text belongs to the document, not to whoever imported it
    return (
      isResearchArgument(text as Statement) ||
      (text.statementType === StatementType.option && text.parentId !== place.documentId)
    );
  });
}

const FACES = [-1, -0.5, 0, 0.5, 1];

interface Choice {
  evaluation: number;
  facet?: ResearchFacet;
  wordingId?: string;
}

/** `notNeeded` is for one wording, `wanted` is a face of a consequence; both are votes of their own. */
function readFacet({ place }: ResearchWriter, facet: unknown, wordingId: unknown): Pick<Choice, 'facet' | 'wordingId'> {
  if (facet === undefined || facet === null) return {};
  const { researchLink, researchPartOf = [] } = place.node;
  if (facet === 'wanted' && researchLink === ResearchLink.consequence) return { facet };
  const isIn = typeof wordingId === 'string' && researchPartOf.includes(wordingId);
  if (facet === 'notNeeded' && researchLink === ResearchLink.premise && isIn) return { facet, wordingId };
  throw new Refusal(STATUS.BAD_REQUEST, 'It cannot be answered like this');
}

function readChoice(writer: ResearchWriter, body: Record<string, unknown>): Choice {
  const facet = readFacet(writer, body.facet, body.wordingId);
  if (facet.facet === 'notNeeded') return { ...facet, evaluation: 1 };
  if (facet.facet !== 'wanted') return { evaluation: readVote(body.vote) };
  const face = FACES.find((value) => value === body.vote);
  if (face === undefined) throw new Refusal(STATUS.BAD_REQUEST, 'Choose a face');

  return { ...facet, evaluation: face };
}

function voteRef({ db, identity }: ResearchWriter, argumentId: string, facet?: ResearchFacet, wordingId?: string) {
  const id = [identity.uid, argumentId, facet, wordingId].filter((part) => part !== undefined).join('--');

  return db.collection(Collections.researchExaminations).doc(id);
}

/**
 * POST { vote: 'endorse' | 'reject' | 'cannotJudge' }: say whether it is valid (or true).
 * { facet: 'notNeeded', wordingId }: that wording does without the part.
 * { facet: 'wanted', vote: -1..1 }: how good the consequence would be.
 */
export async function POST(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  return respond('researchApi.examine', async () => {
    const { argumentId } = await params;
    const body = await readBody(request);
    const writer = await openExamination(request, argumentId, body.facet);
    if (writer instanceof NextResponse) return writer;

    const { db, place, identity } = writer;
    const { evaluation, facet, wordingId } = readChoice(writer, body);
    const ref = voteRef(writer, argumentId, facet, wordingId);
    // One question with three answers: saying true or not true takes back "not needed"
    const isVoteOnPart = facet === undefined && place.node.researchLink === ResearchLink.premise;
    const takenBack =
      isVoteOnPart && typeof body.wordingId === 'string' && place.node.researchPartOf?.includes(body.wordingId)
        ? voteRef(writer, argumentId, 'notNeeded', body.wordingId)
        : null;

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
        ...(facet && { facet }),
        ...(wordingId && { wordingId }),
      };
      transaction.set(ref, examination);
      if (takenBack) transaction.delete(takenBack);
      queueScores(transaction, db, place);
    });

    return NextResponse.json({ success: true });
  });
}

/** DELETE: withdraw it. With { facet, wordingId }: that one. */
export async function DELETE(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  return respond('researchApi.withdrawExamination', async () => {
    const { argumentId } = await params;
    const body = await readBody(request);
    const writer = await openExamination(request, argumentId, body.facet);
    if (writer instanceof NextResponse) return writer;

    const { db, place } = writer;
    const { facet, wordingId } = readFacet(writer, body.facet, body.wordingId);
    await db.runTransaction(async (transaction) => {
      transaction.delete(voteRef(writer, argumentId, facet, wordingId));
      queueScores(transaction, db, place);
    });

    return NextResponse.json({ success: true });
  });
}
