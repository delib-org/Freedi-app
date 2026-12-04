/** Everything a reader sees of a Research Mode document, read at once. */
import type { Firestore } from 'firebase-admin/firestore';
import {
  AdminPermissionLevel,
  Collections,
  currentWordingIdOf,
  DialogicType,
  EvidenceRelation,
  EvidenceStatus,
  isCloseToReplacing,
  isDiscussedParagraph,
  isDocumentItem,
  isPartNeeded,
  isEarlierWording,
  isEligibleToReplace,
  isUsedOutsideMode,
  isResearchArgument,
  isResearchPart,
  isResearchQuestion,
  isScoredArgument,
  resolveResearchModeAdvanced,
  ResearchLink,
  ResearchReplacementState,
  stableDays,
  Statement,
  StatementType,
} from '@freedi/shared-types';
import type { ParticipantIdentity } from '@/lib/auth/requestIdentity';
import { isDocumentFrozen } from '@/lib/admin/documentStatus';
import { checkAdminAccess, checkPermission } from '@/lib/utils/adminAccess';
import { denyResearchWrite, STATUS } from './access';
import type { ArgumentView, AuthorView, DocumentItemView, PartView, Polarity, QuestionView, ReplacementView, ResearchDocumentView, WordingView, WriteBlock } from './viewTypes';
import { readVotes, VoteDoc } from './wordings';
import { readFollowing } from './followers';
import { hidesNames } from './names';

/** Values in one Firestore `in` filter. */
const IN_LIMIT = 30;
const EVEN = 0.5;

interface SignSettings {
  enableSuggestions?: boolean;
  hideUserIdentity?: boolean;
  researchModeAdvanced?: unknown;
}

async function readProposals(db: Firestore, paragraphs: Statement[]): Promise<Statement[]> {
  const paragraphIds = paragraphs.map(({ statementId }) => statementId);
  const byId = new Map(paragraphs.map((paragraph) => [paragraph.statementId, paragraph]));
  const isUsed = (proposal: Statement): boolean => {
    const paragraph = byId.get(proposal.parentId);

    return paragraph !== undefined && isUsedOutsideMode(paragraph, proposal);
  };
  // A text that is or was current stays, even when its proposal is hidden
  const wasCurrent = ({ parentId, statementId }: Statement): boolean => {
    const paragraph = byId.get(parentId);

    return (
      paragraph !== undefined &&
      (currentWordingIdOf(paragraph) === statementId || isEarlierWording(paragraph, statementId))
    );
  };
  const chunks: string[][] = [];
  for (let start = 0; start < paragraphIds.length; start += IN_LIMIT) {
    chunks.push(paragraphIds.slice(start, start + IN_LIMIT));
  }
  const snapshots = await Promise.all(
    chunks.map((ids) =>
      db
        .collection(Collections.statements)
        .where('parentId', 'in', ids)
        .where('statementType', '==', StatementType.option)
        .get()
    )
  );

  return snapshots
    .flatMap(({ docs }) => docs.map((doc) => doc.data() as Statement))
    // Without a score the server never admitted it
    .filter((proposal) => (proposal.hide !== true || wasCurrent(proposal)) && !isUsed(proposal) && proposal.researchScore !== undefined);
}

async function readWriteBlock(
  db: Firestore,
  documentId: string,
  identity: ParticipantIdentity | null
): Promise<WriteBlock> {
  if (await isDocumentFrozen(db, documentId)) return 'frozen';
  const denied = await denyResearchWrite(db, documentId, identity);
  if (!denied) return null;

  return denied.status === STATUS.UNAUTHORIZED ? 'signIn' : 'readOnly';
}

/** Live arguments, their earlier versions, and deleted ones that still have a live argument below. */
function argumentsToShow(all: Statement[], roots: Set<string>): Statement[] {
  const byId = new Map(all.map((argument) => [argument.statementId, argument]));
  const shown = new Set<string>();

  for (const argument of all) {
    if (argument.hide === true && !argument.researchSupersededBy) continue;
    const path: string[] = [];
    let current: Statement | undefined = argument;
    while (current && !path.includes(current.statementId)) {
      path.push(current.statementId);
      if (roots.has(current.parentId)) {
        path.forEach((id) => shown.add(id));
        break;
      }
      current = byId.get(current.parentId);
    }
  }

  return all.filter(({ statementId }) => shown.has(statementId));
}

function wordingOf(argument: Statement, byId: Map<string, Statement>): string {
  let current = argument;
  for (let parent = byId.get(current.parentId); parent; parent = byId.get(current.parentId)) {
    current = parent;
  }

  return current.parentId;
}

function polarityOf(argument: Statement): { chosen: Polarity; counted: Polarity } {
  const chosen: Polarity = argument.dialecticType === DialogicType.critique ? 'critique' : 'strengthen';
  const counted: Polarity | undefined =
    argument.relation === undefined
      ? undefined
      : argument.relation === EvidenceRelation.falsify
        ? 'critique'
        : 'strengthen';

  return { chosen, counted: counted ?? chosen };
}

/** Same person, same number, in the order they first wrote. */
function numberAuthors(written: Statement[]): Map<string, number> {
  const numbers = new Map<string, number>();
  for (const { creatorId } of [...written].sort((a, b) => a.createdAt - b.createdAt)) {
    if (!numbers.has(creatorId)) numbers.set(creatorId, numbers.size + 1);
  }

  return numbers;
}

function voteOf(votes: VoteDoc[], uid: string | undefined): number | null {
  return votes.find(({ evaluatorId }) => evaluatorId === uid)?.evaluation ?? null;
}

function groupVotes(votes: VoteDoc[]): Map<string, VoteDoc[]> {
  const groups = new Map<string, VoteDoc[]>();
  for (const vote of votes) groups.set(vote.statementId, [...(groups.get(vote.statementId) ?? []), vote]);

  return groups;
}

export async function readResearchDocument(
  db: Firestore,
  document: Statement,
  documentId: string,
  identity: ParticipantIdentity | null
): Promise<ResearchDocumentView> {
  const statements = db.collection(Collections.statements);
  const settings = (document as { signSettings?: SignSettings }).signSettings ?? {};
  const [children, evidence] = await Promise.all([
    statements.where('parentId', '==', documentId).get(),
    statements.where('researchDocumentId', '==', documentId).get(),
  ]);
  const paragraphs = children.docs
    .map((doc) => doc.data() as Statement)
    .filter(isDiscussedParagraph)
    .sort((a, b) => (a.doc?.order ?? 0) - (b.doc?.order ?? 0));
  const written = evidence.docs.map((doc) => doc.data() as Statement).filter(isResearchArgument);
  const items = written.filter((item) => isDocumentItem(item) && item.hide !== true);
  const documentQuestions = items.filter(isResearchQuestion).sort((a, b) => a.createdAt - b.createdAt);
  const proposals = await readProposals(db, [...paragraphs, ...documentQuestions]);
  const wordings = [...paragraphs, ...proposals];
  const wordingIds = wordings.map(({ statementId }) => statementId);
  const allArguments = written.filter(isScoredArgument);
  const wordingIdSet = new Set(wordingIds);
  const parts = written.filter(
    (part) =>
      isResearchPart(part) && part.hide !== true && (part.researchPartOf ?? []).some((id) => wordingIdSet.has(id))
  );
  const shown = argumentsToShow(allArguments, new Set([...wordingIds, ...parts.map(({ statementId }) => statementId)]));
  const byId = new Map(shown.map((argument) => [argument.statementId, argument]));

  const [evaluations, examinations, writeBlock, access, states, following] = await Promise.all([
    readVotes(db, Collections.evaluations, wordingIds),
    readVotes(db, Collections.researchExaminations, [...byId.keys(), ...parts.map(({ statementId }) => statementId)]),
    readWriteBlock(db, documentId, identity),
    identity?.verified ? checkAdminAccess(db, documentId, identity.uid) : null,
    db.collection(Collections.researchReplacements).where('documentId', '==', documentId).get(),
    readFollowing(db, documentId, identity),
  ]);
  const evaluationsOf = groupVotes(
    evaluations.filter((vote) => vote.source === 'sign' && vote.isResearcher === true)
  );
  const examinationsOf = groupVotes(examinations.filter(({ facet }) => facet === undefined));
  const facetsOf = groupVotes(examinations.filter(({ facet }) => facet !== undefined));
  const authorNumbers = numberAuthors([...proposals, ...written]);
  const isMine = (statement: Statement): boolean => statement.creatorId === identity?.uid;

  const author = (statement: Statement): AuthorView => ({
    isMine: isMine(statement),
    authorName: hidesNames(document) ? null : (statement.creator?.displayName ?? null),
    authorNumber: authorNumbers.get(statement.creatorId) ?? 0,
  });

  const stoodIds = new Set(
    written
      .filter(({ hide, researchValidity }) => hide !== true && (researchValidity?.stands ?? 0) > EVEN)
      .map(({ statementId }) => statementId)
  );
  const toArgument = (argument: Statement): ArgumentView => {
    const isDeleted = argument.hide === true;
    const isGone = isDeleted && !argument.researchSupersededBy;
    const cast = (examinationsOf.get(argument.statementId) ?? []).filter(
      ({ evaluatorId }) => evaluatorId !== argument.creatorId
    );

    return {
      ...(isGone ? { isMine: false, authorName: null, authorNumber: 0 } : author(argument)),
      argumentId: argument.statementId,
      parentId: argument.parentId,
      text: isGone ? '' : argument.statement,
      sourceUrl: isGone ? null : (argument.researchSourceUrl ?? null),
      ...polarityOf(argument),
      isScoring: !isDeleted && argument.evidenceStatus === EvidenceStatus.pending,
      isDeleted,
      validity: argument.researchValidity ?? null,
      endorsements: cast.filter(({ evaluation }) => evaluation > 0).length,
      rejections: cast.filter(({ evaluation }) => evaluation < 0).length,
      myVote: voteOf(cast, identity?.uid),
      createdAt: argument.createdAt,
      isCarried: argument.researchCarriedFrom !== undefined,
      isAnswered: argument.researchIsAnswered === true,
      stoodBefore: stoodIds.has(argument.researchCarriedFrom ?? ''),
      supersededBy: argument.researchSupersededBy ?? null,
      answers: argument.researchAnswers ?? null,
    };
  };

  const argumentsOf = new Map<string, Statement[]>();
  for (const argument of shown) {
    const wordingId = wordingOf(argument, byId);
    argumentsOf.set(wordingId, [...(argumentsOf.get(wordingId) ?? []), argument]);
  }

  const answerIdsOf = new Map<string, string[]>();
  const runningProposals = proposals.filter(({ hide }) => hide !== true);
  for (const { statementId, researchAnswers } of [...runningProposals, ...shown.filter(({ hide }) => hide !== true)]) {
    if (researchAnswers) answerIdsOf.set(researchAnswers, [...(answerIdsOf.get(researchAnswers) ?? []), statementId]);
  }
  const toQuestion = (question: Statement): QuestionView => ({
    ...author(question),
    questionId: question.statementId,
    parentId: question.parentId,
    text: question.statement,
    answerIds: answerIdsOf.get(question.statementId) ?? [],
    createdAt: question.createdAt,
  });
  const questions = written
    .filter((question) => isResearchQuestion(question) && question.hide !== true)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(toQuestion);
  const proposalById = new Map(proposals.map((proposal) => [proposal.statementId, proposal]));

  const toPart = (part: Statement, wordingId: string): PartView => {
    const cast = (examinationsOf.get(part.statementId) ?? []).filter(({ evaluatorId }) => evaluatorId !== part.creatorId);
    const facets = facetsOf.get(part.statementId) ?? [];
    const against = facets.filter(
      (vote) => vote.facet === 'notNeeded' && vote.wordingId === wordingId && vote.evaluatorId !== part.creatorId
    );
    const faces = facets.filter(({ facet }) => facet === 'wanted');
    const without = new Set(against.map(({ evaluatorId }) => evaluatorId));
    const judged = cast.filter(({ evaluation, evaluatorId }) => evaluation !== 0 && !without.has(evaluatorId)).length;

    return {
      ...author(part),
      partId: part.statementId,
      link: part.researchLink === ResearchLink.consequence ? ResearchLink.consequence : ResearchLink.premise,
      text: part.statement,
      wordingIds: part.researchPartOf ?? [],
      validity: part.researchValidity ?? null,
      endorsements: cast.filter(({ evaluation }) => evaluation > 0).length,
      rejections: cast.filter(({ evaluation }) => evaluation < 0).length,
      myVote: voteOf(cast, identity?.uid),
      notNeeded: against.length,
      isMyNotNeeded: against.some(({ evaluatorId }) => evaluatorId === identity?.uid),
      isNeeded: isPartNeeded({ judged, notNeeded: against.length }),
      isFromAnswer: part.researchAnswers !== undefined,
      isInMyWording: (part.researchPartOf ?? []).some((id) => {
        const proposal = proposalById.get(id);

        return proposal !== undefined && isMine(proposal);
      }),
      wanted: faces.length === 0 ? null : faces.reduce((total, { evaluation }) => total + evaluation, 0) / faces.length,
      wantedCount: faces.length,
      myWanted: voteOf(faces, identity?.uid),
      arguments: (argumentsOf.get(part.statementId) ?? []).sort((a, b) => a.createdAt - b.createdAt).map(toArgument),
      createdAt: part.createdAt,
    };
  };

  const paragraphsById = new Map([...paragraphs, ...documentQuestions].map((each) => [each.statementId, each]));
  const toItem = (item: Statement): DocumentItemView => ({
    ...author(item),
    itemId: item.statementId,
    text: item.statement,
    createdAt: item.createdAt,
  });
  const toWording = (wording: Statement): WordingView => {
    const { statementId: wordingId } = wording;
    // An official paragraph may itself be stored as an option
    const isOriginal = wording.statementType !== StatementType.option || wording.parentId === documentId;
    const paragraphId = isOriginal ? wordingId : wording.parentId;
    const paragraph = paragraphsById.get(paragraphId) ?? wording;
    const isCurrent = currentWordingIdOf(paragraph) === wordingId;
    const earlier = (paragraph.researchEarlierWordings ?? []).find((each) => each.wordingId === wordingId);
    const cast = evaluationsOf.get(wordingId) ?? [];

    return {
      ...author(wording),
      // The current wording belongs to the document, not to whoever imported it
      ...(isOriginal && { isMine: false, authorName: null, authorNumber: 0 }),
      wordingId,
      paragraphId,
      isCurrent,
      text: isCurrent ? paragraph.statement : (earlier?.text ?? wording.statement),
      note: isOriginal ? null : (wording.reasoning ?? null),
      replacedAt: earlier?.replacedAt ?? null,
      improvesOn: wording.researchImprovesOn ?? null,
      score: wording.researchScore ?? null,
      evaluators: cast.length,
      myEvaluation: voteOf(cast, identity?.uid),
      createdAt: wording.createdAt,
      arguments: (argumentsOf.get(wordingId) ?? [])
        .sort((a, b) => a.createdAt - b.createdAt)
        .map(toArgument),
      questions: questions.filter(
        ({ parentId }) =>
          parentId === wordingId || (argumentsOf.get(wordingId) ?? []).some(({ statementId }) => statementId === parentId)
      ),
      parts: parts
        .filter(({ researchPartOf }) => researchPartOf?.includes(wordingId))
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((part) => toPart(part, wordingId)),
      answers: wording.researchAnswers ?? null,
    };
  };

  const views = wordings.map(toWording);
  const advanced = resolveResearchModeAdvanced(settings.researchModeAdvanced);
  const now = Date.now();
  const toReplacement = (state: ResearchReplacementState): ReplacementView => ({
    paragraphId: state.paragraphId,
    candidateId: state.candidateId,
    blocks: state.blocks,
    probability: state.probability,
    certaintyNeeded: advanced.closureThreshold,
    days: Math.min(stableDays(state, now), advanced.waitingPeriodDays),
    totalDays: advanced.waitingPeriodDays,
    isClose: isCloseToReplacing(state),
    isEligible: isEligibleToReplace(state, advanced.waitingPeriodDays, now),
  });

  return {
    documentId,
    myId: identity?.uid ?? null,
    following,
    writeBlock,
    isAdmin: access ? checkPermission(access.permissionLevel, AdminPermissionLevel.admin) : false,
    canPropose: settings.enableSuggestions === true,
    documentQuestions: documentQuestions.map(toItem),
    processNotes: items
      .filter(({ researchLink }) => researchLink === ResearchLink.note)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(toItem),
    // Current first in each paragraph, also after a replacement
    wordings: views
      .filter(({ replacedAt }) => replacedAt === null)
      .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent)),
    earlier: views
      .filter(({ replacedAt }) => replacedAt !== null)
      .sort((a, b) => (b.replacedAt ?? 0) - (a.replacedAt ?? 0)),
    replacements: states.docs
      .map((doc) => doc.data() as ResearchReplacementState)
      .filter((state) => {
        const paragraph = paragraphsById.get(state.paragraphId);

        return paragraph !== undefined && currentWordingIdOf(paragraph) === state.currentId;
      })
      .map(toReplacement),
  };
}
