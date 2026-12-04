import { ResearchLink, UNTESTED_RESEARCH_SCORE } from '@freedi/shared-types';
import {
  consequenceGroup, findArgument, nextWaiting, partStateOf, questionsForMe,
  ancestorsOf, argumentVerdict, buildSearch, countedWith, evaluationResult, replacementSteps, hasWordings, isMissing, orphanDrafts, webLink, isWantedNotHolding, isWaiting, keepOrder, matchesFilter, orderArguments,
  orderWordings, parseLocation, resolveLocation, waitingForMe, wordStateOf,
} from '../view';
import type { ArgumentView, PartView, QuestionView, ReplacementView, ResearchDocumentView, WordingView } from '../viewTypes';

const argument = (argumentId: string, change: Partial<ArgumentView> = {}): ArgumentView => ({
  argumentId, parentId: 'p', text: argumentId, sourceUrl: null, chosen: 'critique', counted: 'critique', isScoring: false,
  isDeleted: false, validity: null, endorsements: 0, rejections: 0, myVote: null, createdAt: 1, isMine: false,
  authorName: 'A', authorNumber: 1, isCarried: false, isAnswered: false, stoodBefore: false, supersededBy: null, answers: null, ...change,
});
const validity = (stands: number) => ({ alpha: 2, beta: 2, stands, modelVersion: 'x' });
const wording = (args: ArgumentView[] = [], change: Partial<WordingView> = {}, mean = 0.5, evaluation = 0): WordingView => ({
  wordingId: 'p', paragraphId: 'p', isCurrent: true, text: 'Text', improvesOn: null, evaluators: 3, myEvaluation: null,
  score: { ...UNTESTED_RESEARCH_SCORE, mean, evaluation }, createdAt: 1, isMine: false, authorName: null, authorNumber: 0, note: null, replacedAt: null,
  arguments: args, questions: [], parts: [], answers: null, ...change,
});
const view = (...wordings: WordingView[]): ResearchDocumentView => ({
  documentId: 'd', writeBlock: null, isAdmin: false, canPropose: true, wordings, earlier: [], documentQuestions: [], processNotes: [], replacements: [], myId: null,
});
const stood = argument('k1', { endorsements: 3, validity: validity(0.9) });
const failed = argument('k2', { rejections: 3, validity: validity(0.1) });
const support = (id: string) => argument(id, { endorsements: 3, counted: 'strengthen', validity: validity(0.9) });

describe('word states', () => {
  it.each([
    ['untested', [argument('k1')], 0.5],
    ['early', [stood], 0.3],
    ['refuted', [stood, failed], 0.31],
    ['contested', [stood, failed], 0.5],
    ['holding', [support('s'), failed], 0.64],
    // Support alone is not a test survived
    ['early', [support('s1'), support('s2')], 0.7],
    // Low, but with no standing critique
    ['contested', [failed, support('s')], 0.35],
  ] as const)('%s', (state, args, mean) => {
    expect(wordStateOf(wording([...args], {}, mean))).toBe(state);
  });

  it('the same point said again is one argument examined', () => {
    const again = [failed, argument('k3', { rejections: 1 })].map((each) => ({ ...each, validity: { ...validity(0.1), groupId: 'k2' } }));
    expect(wordStateOf(wording(again, {}, 0.64))).toBe('early');
    expect(countedWith(wording(again), again[0]).map(({ argumentId }) => argumentId)).toEqual(['k3']);
    expect(countedWith(wording([failed, stood]), failed)).toEqual([]);
  });

  it('a "cannot judge" does not examine', () => {
    expect(wordStateOf(wording([argument('k1', { myVote: 0 })]))).toBe('untested');
  });

  it('flags a wanted wording that does not hold up, only when tested', () => {
    expect(isWantedNotHolding(wording([stood], {}, 0.3, 0.5))).toBe(true);
    expect(isWantedNotHolding(wording([stood], { evaluators: 1 }, 0.3, 0.5))).toBe(false);
    expect(isWantedNotHolding(wording([stood], {}, 0.3, -0.5))).toBe(false);
    expect(isWantedNotHolding(wording([], {}, 0.3, 0.5))).toBe(false);
  });
});

describe('waiting', () => {
  const below = argument('k2', { parentId: 'k1', endorsements: 1 });

  it('an examined answer, at any depth, examines what is above', () => {
    expect(isWaiting(wording([argument('k1'), below]), argument('k1'))).toBe(false);
  });

  it('nothing under a deleted argument waits', () => {
    const child = argument('k2', { parentId: 'k1' });
    expect(isWaiting(wording([argument('k1', { isDeleted: true }), child]), child)).toBe(false);
  });

  it('for me: not mine, and not answered, "cannot judge" included', () => {
    const args = [argument('mine', { isMine: true }), argument('passed', { myVote: 0 }), argument('open')];
    expect(waitingForMe(view(wording(args))).map(({ id }) => id)).toEqual(['open']);
  });
});

describe('order', () => {
  const proposal = (wordingId: string, combined: number, createdAt: number) =>
    wording([], { wordingId, isCurrent: false, createdAt, score: { ...UNTESTED_RESEARCH_SCORE, combined } });
  const ids = (list: WordingView[]) => list.map(({ wordingId }) => wordingId);

  it('current first, then combined score, then oldest', () => {
    const all = [proposal('b', 0.1, 3), proposal('c', 0.5, 4), proposal('a', 0.1, 2), wording()];
    expect(ids(orderWordings(all, 'score'))).toEqual(['p', 'c', 'a', 'b']);
    expect(ids(orderWordings(all, 'newest'))).toEqual(['p', 'c', 'b', 'a']);
  });

  it('arguments: waiting first, then most examined', () => {
    const args = [failed, argument('k9', { endorsements: 5 }), argument('new')];
    expect(orderArguments(wording(args), args).map(({ argumentId }) => argumentId)).toEqual(['new', 'k9', 'k2']);
  });

  it('keeps what was seen and adds the new at the end', () => {
    expect(keepOrder(['b', 'a'], ['a', 'new', 'b'], (id) => id)).toEqual(['b', 'a', 'new']);
  });
});

describe('location', () => {
  const document = view(wording([argument('k1'), argument('k2', { parentId: 'k1' })]));

  it('an argument alone resolves its wording and paragraph', () => {
    expect(resolveLocation(document, { argument: 'k2' })).toMatchObject({ paragraph: 'p', wording: 'p', argument: 'k2' });
  });

  it('what is gone falls back to the paragraph', () => {
    expect(resolveLocation(document, { argument: 'x', wording: 'y', paragraph: 'p' })).toEqual({ paragraph: 'p', show: undefined });
  });

  it('round-trips and keeps the other parameters', () => {
    const search = buildSearch('?lang=he&argument=old', { paragraph: 'p', show: 'waiting' });
    expect(search).toBe('?lang=he&paragraph=p&show=waiting');
    expect(parseLocation(search)).toMatchObject({ paragraph: 'p', show: 'waiting', argument: undefined });
    expect(parseLocation('?show=bad').show).toBeUndefined();
  });

  it('gives the path above an argument', () => {
    const [current] = document.wordings;
    expect(ancestorsOf(current, current.arguments[1]).map(({ argumentId }) => argumentId)).toEqual(['k1']);
  });
});

it('filters paragraphs', () => {
  const document = view(wording([argument('k1')]), wording([], { wordingId: 'q', paragraphId: 'q', isMine: true }));
  expect(matchesFilter(document, 'p', 'waiting')).toBe(true);
  expect(matchesFilter(document, 'q', 'waiting')).toBe(false);
  expect(matchesFilter(document, 'q', 'mine')).toBe(true);
  expect(matchesFilter(document, 'q', 'all')).toBe(true);
});

it('only discussed paragraphs have wordings', () => {
  expect(hasWordings({ type: 'paragraph', content: 'x' })).toBe(true);
  expect(hasWordings({ type: 'h2', content: 'x' })).toBe(false);
  expect(hasWordings({ content: ' ' })).toBe(false);
  expect(hasWordings({ content: 'x', isNonInteractive: true })).toBe(false);
});

it('one examination deep in a branch is one test', () => {
  const reply = argument('k2', { parentId: 'k1', endorsements: 1 });
  expect(wordStateOf(wording([argument('k1'), reply]))).toBe('early');
});

it('knows what is gone, and keeps the text written on it', () => {
  const document = view(wording([argument('k1')]));
  expect(isMissing(document, { argument: 'k1' })).toBe(false);
  expect(isMissing(document, { argument: 'gone' })).toBe(true);
  expect(isMissing(document, {})).toBe(false);
  const drafts = new Map([['answer:k1', { text: 'a' }], ['answer:gone', { text: 'b' }]]);
  expect(orphanDrafts(document, drafts)).toEqual([{ text: 'b' }]);
});

it('links only to the web', () => {
  expect(webLink('https://example.com/a')?.host).toBe('example.com');
  expect(webLink('javascript:alert(1)')).toBeNull();
  expect(webLink('nonsense')).toBeNull();
});

it('keeps an earlier wording reachable, and out of the work', () => {
  const old = wording([argument('k1')], { replacedAt: 5 });
  const now = wording([], { wordingId: 'o' });
  const document = { ...view(now), earlier: [old] };
  expect(resolveLocation(document, { argument: 'k1' })).toMatchObject({ wording: 'p', paragraph: 'p' });
  expect(waitingForMe(document)).toEqual([]);
});

it('"near" is the paragraphs whose replacement only waits', () => {
  const replacement = {
    paragraphId: 'p', candidateId: 'o', blocks: [], probability: 0.95, certaintyNeeded: 0.9, days: 1, totalDays: 7,
    isClose: true, isEligible: false,
  };
  expect(matchesFilter({ ...view(wording()), replacements: [replacement] }, 'p', 'near')).toBe(true);
  expect(matchesFilter(view(wording()), 'p', 'near')).toBe(false);
});

describe('what the reader is told', () => {
  it.each([
    ['stands', stood],
    ['falls', failed],
    ['undecided', argument('k', { endorsements: 1, validity: validity(0.5) })],
    [null, argument('k', { validity: validity(0.9) })],
    [null, argument('k', { endorsements: 1, validity: validity(0.9), isScoring: true })],
    [null, argument('k', { endorsements: 1, validity: validity(0.9), isDeleted: true })],
  ])('verdict %s', (verdict, each) => {
    expect(argumentVerdict(wording([each]), each)).toBe(verdict);
  });

  it.each([
    ['for', 0.5, 3], ['against', -0.2, 3], ['even', 0, 2], ['none', 0, 0],
  ] as const)('evaluation %s', (result, evaluation, evaluators) => {
    expect(evaluationResult(wording([], { evaluators }, 0.5, evaluation))).toBe(result);
  });
});

describe('replacement steps', () => {
  const states = (change: Partial<ReplacementView>): string =>
    replacementSteps({
      paragraphId: 'p', candidateId: 'o', blocks: [], probability: 0.9, certaintyNeeded: 0.9, days: 3, totalDays: 7,
      isClose: true, isEligible: false, ...change,
    }).map(({ state }) => state[0]).join('');

  it.each([
    ['nothing proposed', { candidateId: null, blocks: ['noProposal'] }, 'ollllll'],
    ['not tested and not clear', { blocks: ['notTested', 'notClear'] }, 'momomll'],
    ['an argument waits', { blocks: ['waitingCurrent'] }, 'mmmmoll'],
    ['waiting period', {}, 'mmmmmol'],
    ['frozen', { blocks: ['frozen'] }, 'mmmmmol'],
    ['eligible', { isEligible: true }, 'mmmmmmo'],
  ] as Array<[string, Partial<ReplacementView>, string]>)('%s', (_name, change, expected) => {
    expect(states(change)).toBe(expected);
  });
});

describe('parts, questions and old critiques', () => {
  const part = (partId: string, change: Partial<PartView> = {}): PartView => ({
    partId, link: ResearchLink.premise, text: partId, wordingIds: ['p'], validity: null, endorsements: 0, rejections: 0, myVote: null,
    notNeeded: 0, isMyNotNeeded: false, isNeeded: true, isFromAnswer: false, isInMyWording: false, wanted: null, wantedCount: 0,
    myWanted: null, arguments: [], createdAt: 1, isMine: false, authorName: null, authorNumber: 1, ...change,
  });
  const question = (questionId: string, parentId: string, change: Partial<QuestionView> = {}): QuestionView => ({
    questionId, parentId, text: 'Why?', answerIds: [], createdAt: 1, isMine: false, authorName: null, authorNumber: 1, ...change,
  });
  const option = (change: Partial<WordingView>): WordingView => wording([], { wordingId: 'o', isCurrent: false, ...change });
  const ids = (document: ResearchDocumentView): string[] => waitingForMe(document).map(({ id }) => id);

  it('wait in order, a shared part once, and a question never', () => {
    const shared = part('m', { arguments: [argument('below', { parentId: 'm' })] });
    const consequence = part('c', { link: ResearchLink.consequence });
    const document = view(
      wording([argument('k')], { parts: [consequence, shared], questions: [question('q', 'p')] }),
      option({ parts: [shared] }),
    );
    expect(ids(document)).toEqual(['k', 'm', 'below', 'c']);
    expect(nextWaiting(document, { part: 'm' })?.id).toBe('below');
    expect(nextWaiting(document, { part: 'c' })?.id).toBe('k');
    expect(findArgument(document, 'below')?.wording.inPart?.partId).toBe('m');
    expect(orphanDrafts(document, new Map([['answer:below', { text: 'a' }], ['reply:q', { text: 'b' }], ['premise:gone', { text: 'c' }]]))).toEqual([{ text: 'c' }]);
  });

  it('do not wait for whoever is judge in their own case', () => {
    const carried = argument('k', { parentId: 'o', isCarried: true });
    const mine = { isMine: true, arguments: [carried], parts: [part('m', { isInMyWording: true }), part('x', { isMine: true }), part('y', { isMyNotNeeded: true })] };
    expect(ids(view(option(mine)))).toEqual([]);
    expect(ids(view(option({ ...mine, isMine: false, parts: [] })))).toEqual(['k']);
  });

  it('tell how a part stands', () => {
    const state = (change: Partial<PartView>) => partStateOf(wording(), part('m', change));
    expect(state({})).toBe('waiting');
    expect(state({ rejections: 1, validity: validity(0.3) })).toBe('undecided');
    expect(state({ rejections: 2, validity: validity(0.15) })).toBe('failed');
    expect(state({ endorsements: 2, validity: validity(0.8) })).toBe('holds');
    expect(state({ rejections: 2, validity: validity(0.15), isNeeded: false })).toBe('notNeeded');
    expect(state({ link: ResearchLink.consequence, rejections: 1, validity: validity(0.3) })).toBe('failed');
  });

  it('a part opens in the wording asked for, else the current one', () => {
    const document = view(wording([], { parts: [part('m')] }), option({ parts: [part('m')] }));
    expect(resolveLocation(document, { part: 'm', wording: 'o' })).toMatchObject({ wording: 'o', part: 'm' });
    expect(resolveLocation(document, { part: 'm' })).toMatchObject({ wording: 'p', paragraph: 'p' });
    expect(isMissing(document, { part: 'gone' })).toBe(true);
  });

  it('a question on an argument opens that argument', () => {
    const document = view(wording([argument('k')], { questions: [question('q', 'k')] }));
    expect(resolveLocation(document, { question: 'q' })).toMatchObject({ question: 'q', argument: 'k', paragraph: 'p' });
  });

  it('finds open questions on my own text', () => {
    const mine = argument('k', { isMine: true });
    const document = view(wording([mine], { questions: [question('q', 'k'), question('q2', 'p'), question('q3', 'k', { answerIds: ['x'] })] }));
    expect(questionsForMe(document).map(({ questionId }) => questionId)).toEqual(['q']);
  });

  it('consequences: bad, good, and not rated', () => {
    expect([-0.5, 0, 1, null].map((wanted) => consequenceGroup(part('c', { wanted })))).toEqual(['bad', 'unrated', 'good', 'unrated']);
  });
});
