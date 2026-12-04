import { NextRequest, NextResponse } from 'next/server';
import { Collections, isResearchArgument, Statement, StatementType } from '@freedi/shared-types';
import { openForWriting, refuse, respond, ResearchWriter, STATUS } from '@/lib/researchMode/access';
import { checkNotReplaced, readLive } from '@/lib/researchMode/arguments';
import { queueJob } from '@/lib/researchMode/jobs';

interface RouteContext {
  params: Promise<{ argumentId: string }>;
}

async function openSeparation(request: NextRequest, argumentId: string): Promise<ResearchWriter | NextResponse> {
  const writer = await openForWriting(request, argumentId);
  if (writer instanceof NextResponse) return writer;
  if (!isResearchArgument(writer.place.node)) return refuse(STATUS.NOT_FOUND, 'Not found');

  return writer.isAdmin ? writer : refuse(STATUS.FORBIDDEN, 'Only an admin can change what is counted together');
}

/** Change this argument's list, and every other one it is on, in one go. */
async function change(
  { db, place }: ResearchWriter,
  argumentId: string,
  listFor: (argument: Statement, others: Statement[]) => string[] | undefined
): Promise<NextResponse> {
  const statements = db.collection(Collections.statements);

  await db.runTransaction(async (transaction) => {
    await readLive(transaction, db, argumentId);
    await checkNotReplaced(transaction, db, place);
    const below = await transaction.get(
      statements
        .where('parents', 'array-contains', place.wording.statementId)
        .where('statementType', '==', StatementType.evidence)
    );
    const all = below.docs.map((doc) => doc.data() as Statement).filter(isResearchArgument);
    for (const argument of all) {
      const separatedFrom = listFor(argument, all);
      if (separatedFrom === undefined) continue;
      transaction.update(statements.doc(argument.statementId), {
        'researchValidity.separatedFrom': separatedFrom,
      });
    }
    queueJob(transaction, db, 'wording', place.wording.statementId);
  });

  return NextResponse.json({ success: true });
}

/** POST: this argument makes another point than those it is counted with. */
export async function POST(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  return respond('researchApi.separateArgument', async () => {
    const { argumentId } = await params;
    const writer = await openSeparation(request, argumentId);
    if (writer instanceof NextResponse) return writer;

    return change(writer, argumentId, (argument, all) => {
      const { groupId, separatedFrom = [] } = argument.researchValidity ?? {};
      if (argument.statementId !== argumentId || groupId === undefined) return undefined;
      const together = all
        .filter((other) => other.statementId !== argumentId && other.researchValidity?.groupId === groupId)
        .map(({ statementId }) => statementId);

      return [...new Set([...separatedFrom, ...together])];
    });
  });
}

/** DELETE: undo every separation of this argument. */
export async function DELETE(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  return respond('researchApi.joinArgument', async () => {
    const { argumentId } = await params;
    const writer = await openSeparation(request, argumentId);
    if (writer instanceof NextResponse) return writer;

    return change(writer, argumentId, (argument) => {
      const separatedFrom = argument.researchValidity?.separatedFrom;
      if (separatedFrom === undefined) return undefined;
      if (argument.statementId === argumentId) return [];

      return separatedFrom.includes(argumentId) ? separatedFrom.filter((id) => id !== argumentId) : undefined;
    });
  });
}
