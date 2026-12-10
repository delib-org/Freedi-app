/**
 * What happens to an answer after the participant presses submit: check it,
 * decide (split? similar? neither), then merge or add it. Runs in the browser
 * with no UI of its own — every function resolves to where the answer now
 * stands, and never rejects.
 *
 * Spec: docs/ia/mc-background-idea-submit.md, section 5 rule 3.
 */

import { API, VALIDATION } from '@/constants/common';
import { submitRating } from '@/controllers/swipeController';
import { logError, NetworkError } from '@/lib/utils/errorHandling';
import { pieceTextOf, piecesMeetSubmissionRules } from '@/lib/utils/splitPieces';
import type { SplitSuggestion } from '@/types/api';
import {
  AnswerRefusedError,
  createAnswer,
  findMergeTarget,
  mergeInto,
  requestLegacyAnalysis,
  requestPrepare,
  type AnswerAnalysis,
} from './answerApi';
import type {
  AnswerOutcome,
  AnswerRequest,
  PendingAnswerRefusal,
  PendingAnswerResult,
  PieceTarget,
  SplitChoice,
} from './types';

const AUTHOR_AGREEMENT = 1;

export interface PipelineHooks {
  /** The check is over and the answer is now being saved without asking. */
  onSaving?: () => void;
}

/** Give up waiting on a call that has no timeout of its own, so the queue behind it moves on. */
function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new NetworkError('Request timed out')), API.REQUEST_TIMEOUT);
  });

  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

function added(result: PendingAnswerResult): AnswerOutcome {
  return { status: 'added', result };
}

/** Turn a thrown error into the reason shown to the participant; unknown failures are logged. */
function refusalOf(error: unknown, operation: string, request: AnswerRequest): PendingAnswerRefusal {
  if (error instanceof AnswerRefusedError) return error.refusal;

  logError(error, {
    operation,
    userId: request.author.userId,
    questionId: request.questionId,
  });

  return { reason: 'network' };
}

/** Run one saving step; a failure becomes `notAdded` instead of a rejection. */
async function settle(
  request: AnswerRequest,
  operation: string,
  save: () => Promise<PendingAnswerResult>,
): Promise<AnswerOutcome> {
  try {
    return added(await save());
  } catch (error) {
    return { status: 'notAdded', refusal: refusalOf(error, operation, request) };
  }
}

/**
 * Automatic merge: fold the text into the closest existing answer and record
 * the author's +1 on it. The merge is the real outcome; a failed +1 is logged
 * but does not undo it. When the server's same-idea judge refuses, nothing was
 * merged and the text is added as its own answer.
 */
async function mergeAndAgree(
  request: AnswerRequest,
  targetStatementId: string,
  text: string,
): Promise<PendingAnswerResult> {
  const mergedStatementId = await mergeInto(request, { targetStatementId, text, autoMerge: true });
  if (mergedStatementId === null) {
    await createAnswer(request, text);

    return { kind: 'added' };
  }

  const { userId, userName, surveyId } = request.author;
  try {
    await withTimeout(
      submitRating(request.questionId, mergedStatementId, AUTHOR_AGREEMENT, userId, userName, surveyId),
    );
  } catch (error) {
    logError(error, {
      operation: 'answerPipeline.mergeAndAgree.rate',
      userId,
      questionId: request.questionId,
      statementId: mergedStatementId,
    });
  }

  return { kind: 'merged' };
}

/** One piece of a split: merged when auto-merge is on and something is similar, else added. */
async function savePiece(request: AnswerRequest, text: string, known?: PieceTarget): Promise<void> {
  const isEdited = known !== undefined && known.text !== text;
  const { autoMergeSimilar } = request.settings;
  // Words the participant typed into a piece have had no check yet; the lookup runs it
  const mustLookUp = isEdited || (autoMergeSimilar && known?.target === undefined);
  const target = mustLookUp ? await findMergeTarget(request, text) : known?.target;

  if (autoMergeSimilar && target) {
    await mergeAndAgree(request, target, text);

    return;
  }

  await createAnswer(request, text);
}

function splitResult(addedCount: number, total: number): PendingAnswerResult {
  if (addedCount < total) return { kind: 'addedSome', added: addedCount, total };

  return total === 1 ? { kind: 'added' } : { kind: 'addedMany', count: total };
}

/**
 * Add the pieces of a split, one at a time: the per-user limit is counted per
 * request, so pieces sent together would race it. A piece that fails stops
 * the rest (a refusal will refuse what follows too) but cannot hide the ones
 * already added — the result says how many landed.
 */
export async function splitAnswer(
  request: AnswerRequest,
  pieces: SplitSuggestion[],
  pieceTargets: Record<string, PieceTarget>,
): Promise<AnswerOutcome> {
  let addedCount = 0;

  for (const piece of pieces) {
    try {
      await savePiece(request, pieceTextOf(piece), pieceTargets[piece.id]);
      addedCount++;
    } catch (error) {
      const refusal = refusalOf(error, 'answerPipeline.splitAnswer', request);
      if (addedCount === 0) return { status: 'notAdded', refusal };
      break;
    }
  }

  return added(splitResult(addedCount, pieces.length));
}

/** Add the text as one new answer: no split, no merge. */
export function addAnswerAsNew(request: AnswerRequest, init?: RequestInit): Promise<AnswerOutcome> {
  return settle(request, 'answerPipeline.addAnswerAsNew', async () => {
    await createAnswer(request, request.text, init);

    return { kind: 'added' };
  });
}

/**
 * The participant chose "Merge with this answer". A merge the server refuses
 * as a different idea is added as new instead, so the text is never lost.
 */
export function mergeAnswer(request: AnswerRequest, targetStatementId: string): Promise<AnswerOutcome> {
  return settle(request, 'answerPipeline.mergeAnswer', async () => {
    const merged = await mergeInto(request, { targetStatementId, text: request.text, autoMerge: false });
    if (merged !== null) return { kind: 'merged' };
    await createAnswer(request, request.text);

    return { kind: 'added' };
  });
}

/** The whole text, unsplit: merge automatically, ask, or add as new. */
function resolveWholeAnswer(
  request: AnswerRequest,
  similarStatements: SplitChoice['similarStatements'],
  hooks: PipelineHooks,
): Promise<AnswerOutcome> {
  const closest = similarStatements[0];
  if (closest && !request.settings.autoMergeSimilar) {
    return Promise.resolve({ status: 'needsChoice', choice: { type: 'similar', similarStatements } });
  }

  hooks.onSaving?.();
  if (!closest) return addAnswerAsNew(request);

  return settle(request, 'answerPipeline.autoMerge', () =>
    mergeAndAgree(request, closest.statementId, request.text),
  );
}

/** The participant chose "Keep as one answer" on the split choice. */
export function keepAnswerAsOne(
  request: AnswerRequest,
  choice: SplitChoice,
  hooks: PipelineHooks = {},
): Promise<AnswerOutcome> {
  return resolveWholeAnswer(request, choice.similarStatements, hooks);
}

function toSplitChoice(analysis: AnswerAnalysis): SplitChoice {
  const stamp = Date.now();
  const pieceTargets: Record<string, PieceTarget> = {};
  const pieces = analysis.multi.suggestions.map((suggestion, index): SplitSuggestion => {
    const id = `suggestion-${index}-${stamp}`;
    const similar = analysis.pieces?.[index];
    pieceTargets[id] = {
      text: pieceTextOf(suggestion),
      target: similar ? (similar.similarStatements[0]?.statementId ?? null) : undefined,
    };

    return { ...suggestion, id, isRemoved: false };
  });

  return { type: 'split', pieces, pieceTargets, similarStatements: analysis.similarStatements };
}

/**
 * An automatic split is only safe when every piece would survive the submit
 * route. A piece under the word minimum would be refused, and failing
 * silently is worse than asking, so those go to the split choice instead.
 */
function canSplitWithoutAsking(request: AnswerRequest, choice: SplitChoice): boolean {
  if (!request.settings.autoSplitMultiSuggestions) return false;

  return piecesMeetSubmissionRules(choice.pieces.map(pieceTextOf), {
    minWords: request.settings.minWords,
    minChars: VALIDATION.MIN_SOLUTION_LENGTH,
  }).ok;
}

function decide(
  request: AnswerRequest,
  analysis: AnswerAnalysis,
  hooks: PipelineHooks,
): Promise<AnswerOutcome> {
  const isSeveral = analysis.multi.isMultipleSuggestions && analysis.multi.suggestions.length > 1;
  if (!isSeveral) return resolveWholeAnswer(request, analysis.similarStatements, hooks);

  const choice = toSplitChoice(analysis);
  if (!canSplitWithoutAsking(request, choice)) {
    return Promise.resolve({ status: 'needsChoice', choice });
  }

  hooks.onSaving?.();

  return splitAnswer(request, choice.pieces, choice.pieceTargets);
}

/**
 * Check a freshly submitted answer and take it as far as it can go without
 * the participant: one round trip when the combined endpoint is up, the older
 * two parallel calls otherwise.
 */
export async function checkAnswer(
  request: AnswerRequest,
  hooks: PipelineHooks = {},
): Promise<AnswerOutcome> {
  try {
    const analysis = (await requestPrepare(request)) ?? (await requestLegacyAnalysis(request));

    return await decide(request, analysis, hooks);
  } catch (error) {
    return { status: 'notAdded', refusal: refusalOf(error, 'answerPipeline.checkAnswer', request) };
  }
}
