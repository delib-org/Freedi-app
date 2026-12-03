import { NextRequest, NextResponse } from 'next/server';
import { Collections, EvidenceStatus, isResearchArgument, Statement } from '@freedi/shared-types';
import { openForReading, refuse, respond, STATUS } from '@/lib/researchMode/access';
import { readArguments, readVotes } from '@/lib/researchMode/wordings';

/** GET: a wording with its score, and its arguments as a flat list linked by parentId. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ wordingId: string }> }
): Promise<NextResponse> {
  return respond('researchApi.readWording', async () => {
    const { wordingId } = await params;
    const reader = await openForReading(request, wordingId);
    if (reader instanceof NextResponse) return reader;

    const { db, place, identity } = reader;
    if (isResearchArgument(place.node)) return refuse(STATUS.NOT_FOUND, 'Not found');

    const { signSettings } = place.document as { signSettings?: { hideUserIdentity?: boolean } };
    const showNames = signSettings?.hideUserIdentity !== true;
    const liveArguments = await readArguments(db, wordingId);
    const argumentIds = liveArguments.map(({ statementId }) => statementId);
    const [evaluations, examinations] = await Promise.all([
      readVotes(db, Collections.evaluations, [wordingId]),
      readVotes(db, Collections.researchExaminations, argumentIds),
    ]);
    const isMine = (uid: string): boolean => identity?.uid === uid;

    const toArgument = (argument: Statement) => {
      const cast = examinations.filter(
        (vote) =>
          vote.statementId === argument.statementId &&
          vote.evaluatorId !== argument.creatorId
      );

      return {
        argumentId: argument.statementId,
        parentId: argument.parentId,
        text: argument.statement,
        dialecticType: argument.dialecticType,
        relation: argument.relation ?? null,
        isScoring: argument.evidenceStatus === EvidenceStatus.pending,
        validity: argument.researchValidity,
        endorsements: cast.filter(({ evaluation }) => evaluation > 0).length,
        rejections: cast.filter(({ evaluation }) => evaluation < 0).length,
        myVote: cast.find(({ evaluatorId }) => isMine(evaluatorId))?.evaluation ?? null,
        isMine: isMine(argument.creatorId),
        authorName: showNames ? (argument.creator?.displayName ?? null) : null,
        createdAt: argument.createdAt,
      };
    };

    return NextResponse.json({
      wordingId,
      documentId: place.documentId,
      paragraphId: place.paragraph.statementId,
      isCurrent: wordingId === place.paragraph.statementId,
      text: place.wording.statement,
      score: place.wording.researchScore ?? null,
      myEvaluation:
        evaluations.find((vote) => vote.isResearcher === true && isMine(vote.evaluatorId))
          ?.evaluation ?? null,
      arguments: liveArguments.sort((a, b) => a.createdAt - b.createdAt).map(toArgument),
    });
  });
}
