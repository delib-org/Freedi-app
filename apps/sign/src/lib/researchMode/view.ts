/** Pure rules of the Research Mode screens (docs/ia/sign-research-mode.md). */
import type { ReplacementBlock } from '@freedi/shared-types';
import type { ArgumentView, Polarity, ReplacementView, ResearchDocumentView, WordingView } from './viewTypes';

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
  show?: ShowFilter;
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
  if (argument.endorsements + argument.rejections > 0) return true;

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

export function waitsForMe(wording: WordingView, argument: ArgumentView): boolean {
  return isWaiting(wording, argument) && !argument.isMine && argument.myVote === null;
}

export function wordStateOf(wording: WordingView): WordState {
  const mean = wording.score?.mean ?? WORD_STATE.EVEN;
  const live = wording.arguments.filter((argument) => !isInert(wording, argument));
  // One examination counts once, not again for every argument above it or said again
  const examined = live.filter(({ endorsements, rejections }) => endorsements + rejections > 0);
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
  for (const wording of allWordings(view)) {
    const argument = wording.arguments.find((candidate) => candidate.argumentId === argumentId);
    if (argument) return { wording, argument };
  }

  return null;
}

/** The most specific part wins; the rest follows from it. */
export function resolveLocation(view: ResearchDocumentView, location: ResearchLocation): ResearchLocation {
  const { show, argument, wording: wordingId, paragraph } = location;
  const found = argument ? findArgument(view, argument) : null;
  if (found) {
    return { show, argument, wording: found.wording.wordingId, paragraph: found.wording.paragraphId };
  }
  const wording = allWordings(view).find((candidate) => candidate.wordingId === wordingId);

  return wording
    ? { show, wording: wording.wordingId, paragraph: wording.paragraphId }
    : { show, paragraph };
}

/** The address points at something that is not here (any more). */
export function isMissing(view: ResearchDocumentView, { argument, wording, paragraph }: ResearchLocation): boolean {
  if (argument) return findArgument(view, argument) === null;
  if (wording) return !allWordings(view).some(({ wordingId }) => wordingId === wording);

  return paragraph !== undefined && wordingsOf(view, paragraph).length === 0;
}

/** Text being written, by what it is written on. */
export interface Draft {
  text: string;
  sourceUrl?: string;
  polarity?: Polarity | null;
}

/** Drafts whose place is gone, so no form can show them. */
export function orphanDrafts(view: ResearchDocumentView, drafts: Map<string, Draft>): Draft[] {
  const places = new Set(
    view.wordings.flatMap((wording) => [
      wording.wordingId,
      ...wording.arguments.filter((each) => !isInert(wording, each)).map(({ argumentId }) => argumentId),
    ])
  );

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

export function waitingForMe(view: ResearchDocumentView): ArgumentView[] {
  return view.wordings.flatMap((wording) =>
    orderArguments(wording, wording.arguments).filter((argument) => waitsForMe(wording, argument))
  );
}

function isMyWork(wording: WordingView): boolean {
  return wording.isMine || wording.arguments.some(({ isMine }) => isMine);
}

export function matchesFilter(view: ResearchDocumentView, paragraphId: string, show: ShowFilter): boolean {
  const wordings = wordingsOf(view, paragraphId);
  if (show === 'waiting') {
    return wordings.some((wording) => wording.arguments.some((argument) => waitsForMe(wording, argument)));
  }
  if (show === 'flagged') return wordings.some(isWantedNotHolding);
  if (show === 'near') return replacementOf(view, paragraphId)?.isClose === true;
  if (show === 'mine') return wordings.some(isMyWork);

  return true;
}

export function parseLocation(search: string): ResearchLocation {
  const params = new URLSearchParams(search);
  const read = (name: string): string | undefined => params.get(name) || undefined;
  const show = SHOW_FILTERS.find((filter) => filter === params.get('show'));

  return { paragraph: read('paragraph'), wording: read('wording'), argument: read('argument'), show };
}

/** Keeps every other parameter of the page. */
export function buildSearch(search: string, location: ResearchLocation): string {
  const params = new URLSearchParams(search);
  for (const name of ['paragraph', 'wording', 'argument', 'show'] as const) {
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
export const REPLACEMENT_STEPS = ['leads', 'survived', 'clear', 'examined', 'stable', 'confirmed'] as const;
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
