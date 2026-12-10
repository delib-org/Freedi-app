import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  Collections,
  isDocumentItem,
  isResearchPart,
  isResearchQuestion,
  isScoredArgument,
  ResearchDraft,
  ResearchDraftRequest,
  researchDraftId,
  ResearchLink,
  Statement,
} from '@freedi/shared-types';
import { openForWriting, Refusal, refuse, respond, ResearchWriter, STATUS } from '@/lib/researchMode/access';
import { readBody, readLive, readText } from '@/lib/researchMode/arguments';
import { plainText } from '@/lib/researchMode/emailContent';
import { queueJob } from '@/lib/researchMode/jobs';
import { documentExcerpt, openFamilyForWriting } from '@/lib/researchMode/family';
import type { ParticipantIdentity } from '@/lib/auth/requestIdentity';
import type { Firestore } from 'firebase-admin/firestore';

/** Each is an AI call. */
const MAX_PER_DAY = 60;
const DAY_LENGTH = 10;

/** From what is stored, so only the answer is the caller's text. */
async function buildRequest(writer: ResearchWriter, body: Record<string, unknown>): Promise<ResearchDraftRequest> {
  const { db, place } = writer;
  const { node, wording } = place;
  if (isDocumentItem(node)) throw new Refusal(STATUS.BAD_REQUEST, 'Only for a wording');
  if (body.kind === 'join') {
    const question = node;
    if (!isResearchQuestion(question)) throw new Refusal(STATUS.BAD_REQUEST, 'Question not found');
    const isOnWording = question.parentId === wording.statementId;
    const asked = isOnWording ? (place.isCurrent ? place.paragraph : wording) : await db.runTransaction((t) => readLive(t, db, question.parentId));

    return {
      kind: 'join',
      sentence: plainText(asked.statement),
      question: question.statement,
      answer: readText(body.answer),
    };
  }
  if (body.kind !== 'premises' && body.kind !== 'consequences') throw new Refusal(STATUS.BAD_REQUEST, 'Unknown kind');
  if (isScoredArgument(node) || isResearchPart(node) || isResearchQuestion(node)) {
    throw new Refusal(STATUS.BAD_REQUEST, 'Only for a wording');
  }
  const link = body.kind === 'premises' ? ResearchLink.premise : ResearchLink.consequence;
  const parts = await db.collection(Collections.statements).where('researchPartOf', 'array-contains', wording.statementId).get();

  return {
    kind: body.kind,
    sentence: plainText(place.isCurrent ? place.paragraph.statement : wording.statement),
    known: parts.docs
      .map((doc) => doc.data() as Statement)
      .filter((part) => part.researchLink === link && part.hide !== true)
      .map(({ statement }) => statement),
  };
}

interface OpenedDraft {
  db: Firestore;
  identity: ParticipantIdentity;
  documentId: string;
  draftRequest: ResearchDraftRequest;
}

/** A wording, or for kind 'question' a whole document: the question it answers. */
async function openTarget(
  request: NextRequest,
  targetId: string,
  body: Record<string, unknown>
): Promise<OpenedDraft | NextResponse> {
  if (body.kind === 'question') {
    const writer = await openFamilyForWriting(request, targetId);
    if (writer instanceof NextResponse) return writer;
    const { db, identity, family, member } = writer;

    return {
      db,
      identity,
      documentId: family.root.statementId,
      draftRequest: { kind: 'question', sentence: plainText(member.statement), document: await documentExcerpt(db, member.statementId) },
    };
  }
  const writer = await openForWriting(request, targetId);
  if (writer instanceof NextResponse) return writer;

  return { db: writer.db, identity: writer.identity, documentId: writer.place.documentId, draftRequest: await buildRequest(writer, body) };
}

/**
 * POST { targetId, kind: 'question' } (a document), or { targetId, kind: 'join', answer } (a question), or { targetId, kind:
 * 'premises' | 'consequences' } (a wording): ask the AI for a draft.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  return respond('researchApi.requestDraft', async () => {
    const body = await readBody(request);
    const { targetId } = body;
    if (typeof targetId !== 'string' || !targetId || targetId.includes('/')) return refuse(STATUS.NOT_FOUND, 'Not found');
    const opened = await openTarget(request, targetId, body);
    if (opened instanceof NextResponse) return opened;

    const { db, documentId, identity, draftRequest } = opened;
    const draftId = researchDraftId(documentId, identity.uid);
    const ref = db.collection(Collections.researchDrafts).doc(draftId);
    const requestId = randomUUID();
    const now = Date.now();
    const day = new Date(now).toISOString().slice(0, DAY_LENGTH);

    await db.runTransaction(async (transaction) => {
      const stored = (await transaction.get(ref)).data() as ResearchDraft | undefined;
      const count = stored?.day === day ? stored.count : 0;
      if (count >= MAX_PER_DAY) throw new Refusal(STATUS.CONFLICT, 'Too many today');
      const draft: ResearchDraft = {
        draftId,
        userId: identity.uid,
        documentId,
        requestId,
        requestedAt: now,
        request: draftRequest,
        result: null,
        day,
        count: count + 1,
      };
      transaction.set(ref, draft);
      queueJob(transaction, db, 'draft', draftId);
    });

    return NextResponse.json({ success: true, requestId });
  });
}

/** GET ?targetId=&requestId=: the caller's own draft; null while it is being written. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  return respond('researchApi.readDraft', async () => {
    const { searchParams } = new URL(request.url);
    const targetId = searchParams.get('targetId') ?? '';
    if (!targetId || targetId.includes('/')) return refuse(STATUS.NOT_FOUND, 'Not found');
    const isQuestion = searchParams.get('kind') === 'question';
    const writer = isQuestion ? await openFamilyForWriting(request, targetId) : await openForWriting(request, targetId);
    if (writer instanceof NextResponse) return writer;

    const { db, identity } = writer;
    const documentId = 'place' in writer ? writer.place.documentId : writer.family.root.statementId;
    const ref = db.collection(Collections.researchDrafts).doc(researchDraftId(documentId, identity.uid));
    const draft = (await ref.get()).data() as ResearchDraft | undefined;
    const isThis = draft?.requestId === searchParams.get('requestId');

    return NextResponse.json({ texts: isThis ? draft?.result : null, hasFailed: isThis && draft?.hasFailed === true });
  });
}
