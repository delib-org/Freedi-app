/** A new wording in Research Mode: refused when it is already here, and what comes along with it. */
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import {
  carryCritiques,
  Collections,
  critiquesToCarry,
  currentWordingIdOf,
  EvidenceStatus,
  isDocumentQuestion,
  isEarlierWording,
  isResearchPart,
  isResearchQuestion,
  ResearchLink,
  ResearchPlace,
  sameWords,
  Statement,
  StatementType,
  UNTESTED_RESEARCH_SCORE,
} from '@freedi/shared-types';
import { Refusal, STATUS } from './access';
import { buildClaim, readLive, readText } from './arguments';
import { queueJob } from './jobs';

/** The words are already those of another wording of the paragraph. */
export class DuplicateWording extends Error {
  constructor(readonly wordingId: string) {
    super('This wording is already here');
  }
}

export interface Answer {
  questionId: string;
  text: string;
}

export interface NewProposal {
  /** The paragraph it is for. */
  place: ResearchPlace;
  proposal: Statement;
  improvesOn?: string;
  answer?: Answer;
}

/** What a request says about the question it answers. */
export function readAnswer(answers: unknown, text: unknown): Answer | undefined {
  if (answers === undefined) return undefined;
  if (typeof answers !== 'string' || !answers || answers.includes('/')) {
    throw new Refusal(STATUS.BAD_REQUEST, 'Question not found');
  }

  return { questionId: answers, text: readText(text) };
}

/** @throws Refusal unless it is a live question asked exactly there. */
export async function readQuestion(
  transaction: Transaction,
  db: Firestore,
  questionId: string,
  parentId: string | undefined
): Promise<Statement> {
  const question = await readLive(transaction, db, questionId);
  if (!isResearchQuestion(question) || question.parentId !== parentId) {
    throw new Refusal(STATUS.BAD_REQUEST, 'Question not found');
  }

  return question;
}

/** @throws Refusal unless the person asked it there, and nobody answered. */
export async function checkOwnOpenQuestion(
  transaction: Transaction,
  db: Firestore,
  questionId: unknown,
  parentId: string,
  uid: string
): Promise<void> {
  if (typeof questionId !== 'string' || !questionId || questionId.includes('/')) {
    throw new Refusal(STATUS.BAD_REQUEST, 'Question not found');
  }
  const question = await readQuestion(transaction, db, questionId, parentId);
  if (question.creatorId !== uid) throw new Refusal(STATUS.FORBIDDEN, 'Only the asker can turn it into a critique');
  const answers = await transaction.get(
    db.collection(Collections.statements).where('researchAnswers', '==', questionId)
  );
  if (answers.docs.some((doc) => (doc.data() as Statement).hide !== true)) {
    throw new Refusal(STATUS.CONFLICT, 'It was already answered');
  }
}

/** An answer is a part of the new sentence, which can be tested alone. */
function answerPart(place: ResearchPlace, proposal: Statement, question: Statement, answer: Answer): Statement {
  const author = { uid: proposal.creatorId, displayName: proposal.creator?.displayName ?? '' };
  const wordingPlace = { ...place, wording: proposal, node: proposal };
  const text = `${question.statement} ${answer.text}`;

  return {
    ...buildClaim(proposal, wordingPlace, author, text, ResearchLink.premise),
    researchAnswers: question.statementId,
  };
}

/** @throws Refusal when someone answered it already. */
export async function checkNoAnswers(transaction: Transaction, db: Firestore, questionId: string): Promise<void> {
  const answers = await transaction.get(
    db.collection(Collections.statements).where('parentId', '==', questionId).where('statementType', '==', StatementType.option)
  );
  if (answers.docs.some((doc) => (doc.data() as Statement).hide !== true)) {
    throw new Refusal(STATUS.CONFLICT, 'It was already answered');
  }
}

async function checkNotHere(
  transaction: Transaction,
  db: Firestore,
  paragraphId: string,
  text: string
): Promise<void> {
  const statements = db.collection(Collections.statements);
  const [paragraphSnap, options] = await Promise.all([
    transaction.get(statements.doc(paragraphId)),
    transaction.get(
      statements.where('parentId', '==', paragraphId).where('statementType', '==', StatementType.option)
    ),
  ]);
  const paragraph = paragraphSnap.data() as Statement;
  const isQuestion = isDocumentQuestion(paragraph);
  if (isQuestion && paragraph.hide === true) throw new Refusal(STATUS.NOT_FOUND, 'Not found');
  const currentId = currentWordingIdOf(paragraph);
  const running = options.docs
    .map((doc) => doc.data() as Statement)
    .filter(
      (option) =>
        option.hide !== true && option.researchScore !== undefined && !isEarlierWording(paragraph, option.statementId)
    );
  const same = !isQuestion && sameWords(paragraph.statement, text)
    ? currentId
    : running.find((option) => sameWords(option.statement, text))?.statementId;
  if (same !== undefined) throw new DuplicateWording(same);
}

/** Stores it with the critiques it still has to answer, and the parts it shares with the one it improves. */
export async function storeProposal(db: Firestore, input: NewProposal): Promise<void> {
  const { place, proposal, improvesOn, answer } = input;
  const statements = db.collection(Collections.statements);
  const paragraphId = place.paragraph.statementId;

  await db.runTransaction(async (transaction) => {
    await checkNotHere(transaction, db, paragraphId, proposal.statement);
    const question = answer && (await readQuestion(transaction, db, answer.questionId, improvesOn));
    const [below, parts] = improvesOn
      ? await Promise.all([
          transaction.get(
            statements
              .where('parents', 'array-contains', improvesOn)
              .where('statementType', '==', StatementType.evidence)
          ),
          transaction.get(statements.where('researchPartOf', 'array-contains', improvesOn)),
        ])
      : [];
    const now = Date.now();
    const wordingId = proposal.statementId;
    const path = [...(place.paragraph.parents ?? []), place.documentId, paragraphId];
    const originals = improvesOn && below
      ? critiquesToCarry(improvesOn, below.docs.map((doc) => doc.data() as Statement))
      : [];

    transaction.set(statements.doc(wordingId), {
      ...proposal,
      researchScore: UNTESTED_RESEARCH_SCORE,
      ...(improvesOn && { researchImprovesOn: improvesOn }),
      ...(question && answer && { researchAnswers: question.statementId, researchAnswerText: answer.text }),
    });
    for (const copy of carryCritiques(originals, { statementId: wordingId, parents: [...new Set(path)] }, now)) {
      transaction.set(statements.doc(copy.statementId), copy);
      if (copy.evidenceStatus === EvidenceStatus.pending) queueJob(transaction, db, 'argument', copy.statementId);
    }
    for (const doc of parts?.docs ?? []) {
      const shared = doc.data() as Statement;
      if (!isResearchPart(shared) || shared.hide === true) continue;
      transaction.update(statements.doc(shared.statementId), {
        researchPartOf: [...(shared.researchPartOf ?? []), wordingId],
      });
    }
    if (question && answer) {
      const claim = answerPart(place, proposal, question, answer);
      transaction.set(statements.doc(claim.statementId), claim);
    }
    queueJob(transaction, db, 'wording', wordingId);
  });
}
