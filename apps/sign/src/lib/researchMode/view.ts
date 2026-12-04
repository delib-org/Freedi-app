/** Pure rules of the Research Mode screens (docs/ia/sign-research-mode.md). */
import { PREMISE_REFUTED_AT_MOST, ResearchLink, type ReplacementBlock } from '@freedi/shared-types';
import type { ArgumentView, DocumentItemView, PartView, Polarity, QuestionView, ReplacementView, ResearchDocumentView, WordingView } from './viewTypes';

/** To calibrate on one real document before launch (IA spec, Q1). */
export const WORD_STATE = {
  REFUTED_AT_MOST: 0.35,
  HOLDING_AT_LEAST: 0.6,
  NOT_HOLDING_BELOW: 0.45,
  FLAG_MIN_EVALUATORS: 2,
  EVEN: 0.5,
} as const;

export type WordState = 'untested' | 'early' | 'holding' | 'contested' | 'refuted';
export type ShowFilter = 'all' | 'waiting' | 'flagged' | 'near' | 'mine';
export const SHOW_FILTERS: ShowFilter[] = ['all', 'waiting', 'flagged', 'near', 'mine'];

export interface ResearchLocation {
  paragraph?: string;
  wording?: string;
  argument?: string;
  question?: string;
  /** A premise or a consequence. */
  part?: string;
  show?: ShowFilter;
}

/** A part with its arguments, to be shown by the rules of a wording. */
export function scopeOf(wording: WordingView, part: PartView): WordingView {
  return { ...wording, text: part.text, arguments: part.arguments, questions: [], parts: [], score: null, inPart: part };
}

/** The wording itself, and each of its parts. */
function scopesOf(wording: WordingView): WordingView[] {
  return [wording, ...wording.parts.map((part) => scopeOf(wording, part))];
}

/** What the arguments at the top are about. */
export function rootIdOf(wording: WordingView): string {
  return wording.inPart?.partId ?? wording.wordingId;
}

export function childrenOf(wording: WordingView, parentId: string): ArgumentView[] {
  return wording.arguments.filter((argument) => argument.parentId === parentId);
}

/** The other arguments that are counted together with it: they make the same point. */
export function countedWith(wording: WordingView, { argumentId, validity }: ArgumentView): ArgumentView[] {
  if (validity?.groupId === undefined) return [];

  return wording.arguments.filter(
    (other) => other.argumentId !== argumentId && !other.isDeleted && other.validity?.groupId === validity.groupId
  );
}

/** It, or something below it at any depth, has been examined. Under a deleted one nothing counts. */
export function isExamined(wording: WordingView, argument: ArgumentView): boolean {
  if (argument.isDeleted) return false;
  if (argument.isAnswered || argument.endorsements + argument.rejections > 0) return true;

  return childrenOf(wording, argument.argumentId).some((child) => isExamined(wording, child));
}

/** Under a deleted argument: readable, but without weight. */
export function isInert(wording: WordingView, argument: ArgumentView): boolean {
  for (
    let current: ArgumentView | undefined = argument;
    current;
    current = wording.arguments.find(({ argumentId }) => argumentId === current?.parentId)
  ) {
    if (current.isDeleted) return true;
  }

  return false;
}

export function isWaiting(wording: WordingView, argument: ArgumentView): boolean {
  return wording.replacedAt === null && !isInert(wording, argument) && !isExamined(wording, argument);
}

/** Whoever wrote the new text does not say that it answers an old critique. */
export function isOwnCase(wording: WordingView, argument: ArgumentView): boolean {
  if (!argument.isCarried) return false;
  const parent = wording.arguments.find(({ argumentId }) => argumentId === argument.parentId);

  return parent ? parent.isMine : wording.isMine && !wording.isCurrent;
}

export function waitsForMe(wording: WordingView, argument: ArgumentView): boolean {
  return isWaiting(wording, argument) && !argument.isMine && argument.myVote === null && !isOwnCase(wording, argument);
}

export function wordStateOf(wording: WordingView): WordState {
  const mean = wording.score?.mean ?? WORD_STATE.EVEN;
  const live = wording.arguments.filter((argument) => !isInert(wording, argument));
  // One examination counts once, not again for every argument above it or said again
  const examined = live.filter(({ endorsements, rejections, isAnswered }) => isAnswered || endorsements + rejections > 0);
  const examinedCount = new Set(examined.map(({ argumentId, validity }) => validity?.groupId ?? argumentId)).size;
  if (examinedCount === 0) return 'untested';
  if (examinedCount === 1) return 'early';

  const critiques = live.filter(
    (argument) =>
      argument.parentId === wording.wordingId && argument.counted === 'critique' && isExamined(wording, argument)
  );
  const standsOf = ({ validity }: ArgumentView): number => validity?.stands ?? WORD_STATE.EVEN;
  const hasStanding = critiques.some((critique) => standsOf(critique) > WORD_STATE.EVEN);
  const hasSurvived = critiques.some((critique) => standsOf(critique) < WORD_STATE.EVEN);

  if (mean <= WORD_STATE.REFUTED_AT_MOST && hasStanding) return 'refuted';
  if (mean >= WORD_STATE.HOLDING_AT_LEAST) return hasSurvived ? 'holding' : 'early';

  return 'contested';
}

/** The most useful signal: people want it, and it does not survive its tests. */
export function isWantedNotHolding(wording: WordingView): boolean {
  const { score, evaluators } = wording;

  return (
    score !== null &&
    score.evaluation > 0 &&
    evaluators >= WORD_STATE.FLAG_MIN_EVALUATORS &&
    score.mean < WORD_STATE.NOT_HOLDING_BELOW &&
    wordStateOf(wording) !== 'untested'
  );
}

export function wordingsOf(view: ResearchDocumentView, paragraphId: string): WordingView[] {
  return view.wordings.filter((wording) => wording.paragraphId === paragraphId);
}

export function allWordings(view: ResearchDocumentView): WordingView[] {
  return [...view.wordings, ...view.earlier];
}

export function earlierOf(view: ResearchDocumentView, paragraphId: string): WordingView[] {
  return view.earlier.filter((wording) => wording.paragraphId === paragraphId);
}

export function replacementOf(view: ResearchDocumentView, paragraphId: string): ReplacementView | undefined {
  return view.replacements.find((replacement) => replacement.paragraphId === paragraphId);
}

/** Current first, then by combined score; ties oldest first. */
export function orderWordings(wordings: WordingView[], sort: 'score' | 'newest'): WordingView[] {
  const combined = ({ score }: WordingView): number => score?.combined ?? 0;

  return [...wordings].sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    if (sort === 'newest') return b.createdAt - a.createdAt;

    return combined(b) - combined(a) || a.createdAt - b.createdAt;
  });
}

/** Waiting first, then the most examined. */
export function orderArguments(wording: WordingView, siblings: ArgumentView[]): ArgumentView[] {
  const weight = (argument: ArgumentView): number => argument.endorsements + argument.rejections;

  return [...siblings].sort(
    (a, b) =>
      Number(isWaiting(wording, b)) - Number(isWaiting(wording, a)) ||
      weight(b) - weight(a) ||
      a.createdAt - b.createdAt
  );
}

/** Keeps the order the reader saw; what is new goes last. */
export function keepOrder<T>(seen: string[], items: T[], idOf: (item: T) => string): T[] {
  const place = (item: T): number => {
    const index = seen.indexOf(idOf(item));

    return index < 0 ? seen.length : index;
  };

  return items.map((item, index) => ({ item, index })).sort(
    (a, b) => place(a.item) - place(b.item) || a.index - b.index
  ).map(({ item }) => item);
}

export function findArgument(
  view: ResearchDocumentView,
  argumentId: string
): { wording: WordingView; argument: ArgumentView } | null {
  for (const wording of allWordings(view).flatMap(scopesOf)) {
    const argument = wording.arguments.find((candidate) => candidate.argumentId === argumentId);
    if (argument) return { wording, argument };
  }

  return null;
}

export function findQuestion(
  view: ResearchDocumentView,
  questionId: string
): { wording: WordingView; question: QuestionView } | null {
  for (const wording of allWordings(view)) {
    const question = wording.questions.find((candidate) => candidate.questionId === questionId);
    if (question) return { wording, question };
  }

  return null;
}

/** In the wording asked for when it has it; else current, leading, newest, earlier. */
export function findPart(
  view: ResearchDocumentView,
  partId: string,
  wordingId?: string
): { wording: WordingView; part: PartView } | null {
  const having = [...orderWordings(view.wordings, 'score'), ...view.earlier].filter(({ parts }) =>
    parts.some((part) => part.partId === partId)
  );
  const wording = having.find((each) => each.wordingId === wordingId) ?? having[0];
  const part = wording?.parts.find((each) => each.partId === partId);

  return part ? { wording, part } : null;
}

/** The most specific part wins; the rest follows from it. */
export function resolveLocation(view: ResearchDocumentView, location: ResearchLocation): ResearchLocation {
  const { show, argument, wording: wordingId, paragraph, question: questionId, part: partId } = location;
  const found = argument ? findArgument(view, argument) : null;
  if (found) {
    return { show, argument, wording: found.wording.wordingId, paragraph: found.wording.paragraphId };
  }
  const question = questionId ? findQuestion(view, questionId) : null;
  if (question) {
    const { wordingId: askedIn, paragraphId } = question.wording;
    const { parentId } = question.question;

    return { show, question: questionId, ...(parentId !== askedIn && { argument: parentId }), wording: askedIn, paragraph: paragraphId };
  }
  // Its answers stand in it as wordings do in a paragraph
  if (documentQuestionOf(view, questionId)) return { show, paragraph: questionId };
  const part = partId ? findPart(view, partId, wordingId) : null;
  if (part) return { show, part: partId, wording: part.wording.wordingId, paragraph: part.wording.paragraphId };
  const wording = allWordings(view).find((candidate) => candidate.wordingId === wordingId);

  return wording
    ? { show, wording: wording.wordingId, paragraph: wording.paragraphId }
    : { show, paragraph };
}

export function documentQuestionOf(view: ResearchDocumentView, itemId: string | undefined): DocumentItemView | undefined {
  return view.documentQuestions.find((question) => question.itemId === itemId);
}

/** It answers a question about the whole document, so there is no text to replace. */
export function isAnswer(view: ResearchDocumentView | null, { paragraphId }: WordingView): boolean {
  return view !== null && documentQuestionOf(view, paragraphId) !== undefined;
}

/** The best answer, when it is above nothing. */
export function leadingAnswer(view: ResearchDocumentView, itemId: string): WordingView | undefined {
  return orderWordings(wordingsOf(view, itemId), 'score').find(({ score }) => (score?.combined ?? 0) > 0);
}

/** Leading answers, then the document's sentences, that nobody wrote a consequence of. */
export function withoutConsequences(view: ResearchDocumentView): WordingView[] {
  const answers = view.documentQuestions.flatMap(({ itemId }) => leadingAnswer(view, itemId) ?? []);

  return [...answers, ...view.wordings.filter(({ isCurrent }) => isCurrent)].filter(
    (wording) => partsOf(wording, ResearchLink.consequence).length === 0
  );
}

/** The address points at something that is not here (any more). */
export function isMissing(
  view: ResearchDocumentView,
  { argument, wording, paragraph, question, part }: ResearchLocation
): boolean {
  if (argument) return findArgument(view, argument) === null;
  if (question) return findQuestion(view, question) === null && !documentQuestionOf(view, question);
  if (part) return findPart(view, part) === null;
  if (wording) return !allWordings(view).some(({ wordingId }) => wordingId === wording);

  return paragraph !== undefined && wordingsOf(view, paragraph).length === 0 && !documentQuestionOf(view, paragraph);
}

/** Text being written, by what it is written on. */
export interface Draft {
  text: string;
  sourceUrl?: string;
  polarity?: Polarity | null;
}

/** Drafts whose place is gone, so no form can show them. */
export function orphanDrafts(view: ResearchDocumentView, drafts: Map<string, Draft>): Draft[] {
  const places = new Set([
    view.documentId,
    ...view.documentQuestions.map(({ itemId }) => itemId),
    ...view.wordings.flatMap((wording) => [
      wording.wordingId,
      ...wording.questions.map(({ questionId }) => questionId),
      ...wording.parts.map(({ partId }) => partId),
      ...scopesOf(wording).flatMap((scope) =>
        scope.arguments.filter((each) => !isInert(scope, each)).map(({ argumentId }) => argumentId)
      ),
    ]),
  ]);

  return [...drafts].filter(([key]) => !places.has(key.slice(key.indexOf(':') + 1))).map(([, draft]) => draft);
}

/** An http(s) address with its host, or null. */
export function webLink(address: string | null): { href: string; host: string } | null {
  if (!address) return null;
  try {
    const url = new URL(address);

    return url.protocol === 'https:' || url.protocol === 'http:' ? { href: url.href, host: url.hostname } : null;
  } catch {
    return null;
  }
}

/** From the wording down to (not including) the argument. */
export function ancestorsOf(wording: WordingView, argument: ArgumentView): ArgumentView[] {
  const path: ArgumentView[] = [];
  let parentId = argument.parentId;
  for (
    let parent = wording.arguments.find(({ argumentId }) => argumentId === parentId);
    parent;
    parent = wording.arguments.find(({ argumentId }) => argumentId === parentId)
  ) {
    path.unshift(parent);
    parentId = parent.parentId;
  }

  return path;
}

export interface WaitingItem {
  id: string;
  location: Pick<ResearchLocation, 'argument' | 'part' | 'wording'>;
}

/** It needs an answer of this reader. */
export function partWaitsForMe(wording: WordingView, part: PartView): boolean {
  if (wording.replacedAt !== null || part.isMine || part.myVote !== null) return false;

  return part.link === ResearchLink.consequence || (!part.isMyNotNeeded && !part.isInMyWording);
}

function waitingArgumentsIn(scope: WordingView): WaitingItem[] {
  return orderArguments(scope, scope.arguments)
    .filter((argument) => waitsForMe(scope, argument))
    .map(({ argumentId }) => ({ id: argumentId, location: { argument: argumentId } }));
}

function waitingIn(wording: WordingView): WaitingItem[] {
  const parts = [...partsOf(wording, ResearchLink.premise), ...partsOf(wording, ResearchLink.consequence)];

  return [
    ...waitingArgumentsIn(wording),
    ...parts.flatMap((part) => [
      ...(partWaitsForMe(wording, part)
        ? [{ id: part.partId, location: { part: part.partId, wording: wording.wordingId } }]
        : []),
      ...waitingArgumentsIn(scopeOf(wording, part)),
    ]),
  ];
}

/** A part in several wordings waits once. */
export function waitingForMe(view: ResearchDocumentView): WaitingItem[] {
  // Questions about the whole document stand first
  const answers = view.wordings.filter((wording) => isAnswer(view, wording));
  const others = view.wordings.filter((wording) => !isAnswer(view, wording));
  const all = [...answers, ...others].flatMap(waitingIn);

  return all.filter(({ id }, index) => all.findIndex((each) => each.id === id) === index);
}

/** The one after where the reader is, so an item left unanswered is passed over. */
export function nextWaiting(view: ResearchDocumentView, { argument, part }: ResearchLocation): WaitingItem | undefined {
  const here = argument ?? part;
  const waiting = waitingForMe(view);
  const index = waiting.findIndex(({ id }) => id === here);
  const next = waiting[(index + 1) % Math.max(1, waiting.length)];

  return next?.id === here ? undefined : next;
}

export function isOpenQuestion({ answerIds }: QuestionView): boolean {
  return answerIds.length === 0;
}

export function questionsOn(wording: WordingView, parentId: string): QuestionView[] {
  return wording.questions
    .filter((question) => question.parentId === parentId)
    .sort((a, b) => Number(isOpenQuestion(b)) - Number(isOpenQuestion(a)) || b.createdAt - a.createdAt);
}

/** Whether only this reader can, or should, answer it. */
export function isOnMyText(wording: WordingView, { parentId }: QuestionView): boolean {
  if (parentId === wording.wordingId) return wording.isMine && !wording.isCurrent;

  return wording.arguments.some((argument) => argument.argumentId === parentId && argument.isMine && !argument.isDeleted);
}

export function questionsForMe(view: ResearchDocumentView): QuestionView[] {
  return view.wordings.flatMap((wording) =>
    wording.questions.filter((question) => isOpenQuestion(question) && !question.isMine && isOnMyText(wording, question))
  );
}

export function partsOf(wording: WordingView, link: PartView['link']): PartView[] {
  return wording.parts.filter((part) => part.link === link);
}

export type PartState = 'waiting' | 'holds' | 'failed' | 'undecided' | 'notNeeded';

export function partStateOf(wording: WordingView, part: PartView): PartState {
  if (part.link === ResearchLink.premise && !part.isNeeded) return 'notNeeded';
  const scope = scopeOf(wording, part);
  const isTested = part.endorsements + part.rejections > 0 || part.arguments.some((each) => isExamined(scope, each));
  const standing = part.validity?.stands ?? WORD_STATE.EVEN;
  if (!isTested || standing === WORD_STATE.EVEN) return isTested ? 'undecided' : 'waiting';
  if (part.link === ResearchLink.consequence) return standing > WORD_STATE.EVEN ? 'holds' : 'failed';
  if (standing <= PREMISE_REFUTED_AT_MOST) return 'failed';

  return standing > WORD_STATE.EVEN ? 'holds' : 'undecided';
}

export function failedParts({ score, parts }: WordingView): PartView[] {
  return parts.filter(({ partId }) => score?.blockedBy?.includes(partId));
}

export const CONSEQUENCE_GROUPS = ['bad', 'good', 'unrated'] as const;
export type ConsequenceGroup = (typeof CONSEQUENCE_GROUPS)[number];

export function consequenceGroup({ wanted }: PartView): ConsequenceGroup {
  if (wanted === null || wanted === 0) return 'unrated';

  return wanted < 0 ? 'bad' : 'good';
}

/** Waiting first, then the likely ones; unlikely last. */
export function orderParts(wording: WordingView, parts: PartView[]): PartView[] {
  const rank: Record<PartState, number> = { waiting: 0, holds: 1, undecided: 2, failed: 3, notNeeded: 4 };
  const order: Record<PartState, number> = { waiting: 0, failed: 1, undecided: 2, holds: 3, notNeeded: 4 };
  const place = (part: PartView): number =>
    (part.link === ResearchLink.consequence ? rank : order)[partStateOf(wording, part)];

  return [...parts].sort((a, b) => place(a) - place(b) || a.createdAt - b.createdAt);
}

function isMyWork(wording: WordingView): boolean {
  return (
    wording.isMine ||
    wording.arguments.some(({ isMine }) => isMine) ||
    wording.questions.some(({ isMine }) => isMine) ||
    wording.parts.some(({ isMine }) => isMine)
  );
}

export function matchesFilter(view: ResearchDocumentView, paragraphId: string, show: ShowFilter): boolean {
  const wordings = wordingsOf(view, paragraphId);
  if (show === 'waiting') {
    return wordings.some((wording) => waitingIn(wording).length > 0);
  }
  if (show === 'flagged') return wordings.some(isWantedNotHolding);
  if (show === 'near') return replacementOf(view, paragraphId)?.isClose === true;
  if (show === 'mine') return documentQuestionOf(view, paragraphId)?.isMine === true || wordings.some(isMyWork);

  return true;
}

export function parseLocation(search: string): ResearchLocation {
  const params = new URLSearchParams(search);
  const read = (name: string): string | undefined => params.get(name) || undefined;
  const show = SHOW_FILTERS.find((filter) => filter === params.get('show'));

  return { paragraph: read('paragraph'), wording: read('wording'), argument: read('argument'), question: read('question'), part: read('part'), show };
}

/** Keeps every other parameter of the page. */
export function buildSearch(search: string, location: ResearchLocation): string {
  const params = new URLSearchParams(search);
  for (const name of ['paragraph', 'wording', 'argument', 'question', 'part', 'show'] as const) {
    const value = location[name];
    if (value && value !== 'all') params.set(name, value);
    else params.delete(name);
  }
  const text = params.toString();

  return text ? `?${text}` : '';
}

const HEADING = /^h[1-6]$/;

/** Paragraphs with wordings; the server applies the same rule (isDiscussedParagraph). */
export function hasWordings(paragraph: {
  type?: string;
  content?: string;
  isNonInteractive?: boolean;
  isInsertionPoint?: boolean;
}): boolean {
  return (
    !HEADING.test(paragraph.type ?? '') &&
    paragraph.isNonInteractive !== true &&
    paragraph.isInsertionPoint !== true &&
    (paragraph.content ?? '').trim().length > 0
  );
}

const PLAIN_LENGTH = 90;

export function shortText(text: string): string {
  const plain = text
    .replace(/<[^>]*>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

  return plain.length > PLAIN_LENGTH ? `${plain.slice(0, PLAIN_LENGTH)}…` : plain;
}

/** What an examined argument is worth so far; null while nobody examined it. */
export type ArgumentVerdict = 'stands' | 'falls' | 'undecided';

export function argumentVerdict(wording: WordingView, argument: ArgumentView): ArgumentVerdict | null {
  if (argument.validity === null || argument.isScoring || isInert(wording, argument)) return null;
  if (!isExamined(wording, argument)) return null;
  const { stands } = argument.validity;
  if (stands === WORD_STATE.EVEN) return 'undecided';

  return stands > WORD_STATE.EVEN ? 'stands' : 'falls';
}

/** What people answered to "do you want this wording?", in a word. */
export type EvaluationResult = 'none' | 'for' | 'against' | 'even';

export function evaluationResult({ score, evaluators }: WordingView): EvaluationResult {
  if (score === null || evaluators === 0) return 'none';
  if (score.evaluation === 0) return 'even';

  return score.evaluation > 0 ? 'for' : 'against';
}

/** The conditions of a replacement, in the order people meet them. */
export const REPLACEMENT_STEPS = ['leads', 'survived', 'unblocked', 'clear', 'examined', 'stable', 'confirmed'] as const;
export type ReplacementStepName = (typeof REPLACEMENT_STEPS)[number];

export interface ReplacementStep {
  name: ReplacementStepName;
  /** `later`: cannot be known, or has not begun, before the open ones are met. */
  state: 'met' | 'open' | 'later';
  blocks: ReplacementBlock[];
}

const STEP_BLOCKS: Record<ReplacementStepName, ReplacementBlock[]> = {
  leads: ['noProposal', 'noLeader', 'currentLeads'],
  survived: ['notTested'],
  unblocked: ['premise'],
  clear: ['notClear'],
  examined: ['waitingProposed', 'waitingCurrent', 'scoring'],
  stable: ['frozen'],
  confirmed: [],
};

export function replacementSteps({ candidateId, blocks, isEligible }: ReplacementView): ReplacementStep[] {
  return REPLACEMENT_STEPS.map((name) => {
    const own = blocks.filter((block) => STEP_BLOCKS[name].includes(block));
    let state: ReplacementStep['state'] = own.length > 0 ? 'open' : 'met';
    if (name !== 'leads' && candidateId === null) state = 'later';
    else if (name === 'stable' && !isEligible) state = blocks.some((block) => block !== 'frozen') ? 'later' : 'open';
    else if (name === 'confirmed') state = isEligible ? 'open' : 'later';

    return { name, state, blocks: own };
  });
}
