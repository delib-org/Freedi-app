/**
 * @jest-environment jsdom
 */

// Firebase Auth cannot load under jest; the token handling has its own tests.
jest.mock('@/lib/firebase/participantFetch', () => ({
  participantFetch: (input: string, init?: RequestInit) => global.fetch(input, init),
}));
jest.mock('@/controllers/swipeController', () => ({
  submitRating: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/analytics', () => ({ trackSolutionSubmitted: jest.fn() }));
jest.mock('@/lib/utils/errorHandling', () => ({
  ...jest.requireActual('@/lib/utils/errorHandling'),
  logError: jest.fn(),
}));

import type { Statement } from '@freedi/shared-types';
import { submitRating } from '@/controllers/swipeController';
import { ADD_OPTION_CODES, API } from '@/constants/common';
import { moderationMessageKey } from '@/lib/utils/moderationMessage';
import { pieceTextOf } from '@/lib/utils/splitPieces';
import { addAnswerAsNew, keepAnswerAsOne, mergeAnswer, splitAnswer } from '../answerPipeline';
import type { SplitChoice } from '../types';
import {
  CREATED,
  PIECES,
  SIMILAR,
  bodyOf,
  installFetchStub,
  makeRequest,
  type FetchStub,
  type Reply,
} from './pipelineTestKit';

const mockSubmitRating = submitRating as jest.MockedFunction<typeof submitRating>;

let stub: FetchStub;

beforeEach(() => {
  jest.clearAllMocks();
  stub = installFetchStub();
});

describe('addAnswerAsNew', () => {
  it.each<[string, Reply, object]>([
    ['too few words', { status: 400, body: { code: 'MIN_WORDS', minWords: 5 } }, { reason: 'minWords', count: 5 }],
    ['the answer limit', { status: 403, body: { code: 'LIMIT_REACHED' } }, { reason: 'limit' }],
    ['a closed question', { status: 403, body: { code: ADD_OPTION_CODES.DISABLED } }, { reason: 'addDisabled' }],
    ['a broken server', { status: 500, body: {} }, { reason: 'network' }],
  ])('reports %s', async (_name, reply, refusal) => {
    stub.reply({ submit: [reply] });

    expect(await addAnswerAsNew(makeRequest())).toEqual({ status: 'notAdded', refusal });
  });

  it('asks for a rewording when the server refuses the text without a code', async () => {
    stub.reply({ submit: [{ status: 400, body: { error: 'Solution must be at least 3 characters' } }] });

    const outcome = await addAnswerAsNew(makeRequest());

    expect(outcome.status === 'notAdded' && outcome.refusal.reason).toBe('moderation');
  });

  it('passes keepalive through, for a page that is unloading', async () => {
    stub.reply({ submit: [CREATED] });

    await addAnswerAsNew(makeRequest(), { keepalive: true });

    expect(stub.callsTo('submit')[0].keepalive).toBe(true);
  });
});

describe('mergeAnswer', () => {
  it('merges into the answer the participant chose, without a +1 from the client', async () => {
    stub.reply({ merge: [{ body: { statementId: 'existing-1' } }] });

    const outcome = await mergeAnswer(makeRequest(), 'existing-1');

    expect(outcome).toEqual({ status: 'added', result: { kind: 'merged' } });
    expect(bodyOf(stub.callsTo('merge')[0]).autoMerge).toBe(false);
    expect(mockSubmitRating).not.toHaveBeenCalled();
  });

  it('adds the text as new when the server refuses the merge as a different idea', async () => {
    stub.reply({ merge: [{ status: 409, body: { notSameIdea: true } }], submit: [CREATED] });

    expect(await mergeAnswer(makeRequest(), 'existing-1')).toEqual({
      status: 'added',
      result: { kind: 'added' },
    });
  });

  it('reports a closed question and a failed merge', async () => {
    stub.reply({ merge: [{ status: 403, body: { code: ADD_OPTION_CODES.DISABLED } }, { status: 500 }] });

    expect(await mergeAnswer(makeRequest(), 'existing-1')).toEqual({
      status: 'notAdded',
      refusal: { reason: 'addDisabled' },
    });
    expect(await mergeAnswer(makeRequest(), 'existing-1')).toEqual({
      status: 'notAdded',
      refusal: { reason: 'network' },
    });
  });

  it('asks for a rewording when the merge route refuses the text', async () => {
    stub.reply({ merge: [{ status: 400, body: { error: 'Solution text is too short' } }] });

    const outcome = await mergeAnswer(makeRequest(), 'existing-1');

    expect(outcome.status === 'notAdded' && outcome.refusal.reason).toBe('moderation');
  });
});

describe('a request that never answers', () => {
  /** Hangs like a dead connection: settles only when its signal aborts. */
  function hangUntilAborted(_url: string, init?: RequestInit): Promise<Response> {
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
  }

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('is given up after the time limit and reported as a network failure', async () => {
    stub.mockFetch.mockImplementation(hangUntilAborted);
    const settled = jest.fn();

    const saving = addAnswerAsNew(makeRequest()).then((outcome) => {
      settled(outcome);
    });
    await jest.advanceTimersByTimeAsync(API.REQUEST_TIMEOUT - 1);
    expect(settled).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    await saving;

    expect(settled).toHaveBeenCalledWith({ status: 'notAdded', refusal: { reason: 'network' } });
  });

  it('does not let a hung +1 hold a finished merge', async () => {
    stub.reply({ merge: [{ body: { statementId: 'merged-1' } }] });
    mockSubmitRating.mockReturnValueOnce(new Promise(() => undefined));
    const choice: SplitChoice = { type: 'split', pieces: [], pieceTargets: {}, similarStatements: [SIMILAR] };

    const merging = keepAnswerAsOne(makeRequest({ autoMergeSimilar: true }), choice);
    await jest.advanceTimersByTimeAsync(API.REQUEST_TIMEOUT);

    expect(await merging).toEqual({ status: 'added', result: { kind: 'merged' } });
  });
});

describe('splitAnswer', () => {
  const pieces = PIECES.map((piece, index) => ({ ...piece, id: `p${index}`, isRemoved: false }));

  it('says how many pieces landed when a later one is refused, and stops there', async () => {
    stub.reply({ submit: [CREATED, { status: 403, body: { code: 'LIMIT_REACHED' } }] });
    const three = [...pieces, { ...pieces[1], id: 'p2' }];

    const outcome = await splitAnswer(makeRequest(), three, {});

    expect(outcome).toEqual({ status: 'added', result: { kind: 'addedSome', added: 1, total: 3 } });
    expect(stub.callsTo('submit')).toHaveLength(2);
  });

  it('is not added when the first piece is refused', async () => {
    stub.reply({ submit: [{ status: 403, body: { code: ADD_OPTION_CODES.DISABLED } }] });

    expect(await splitAnswer(makeRequest(), pieces, {})).toEqual({
      status: 'notAdded',
      refusal: { reason: 'addDisabled' },
    });
  });

  it('reports one remaining piece as one added answer', async () => {
    stub.reply({ submit: [CREATED] });

    expect(await splitAnswer(makeRequest(), [pieces[0]], {})).toEqual({
      status: 'added',
      result: { kind: 'added' },
    });
  });

  it('looks an edited piece up again before merging it', async () => {
    stub.reply({
      'check-similar': [{ body: { ok: true, similarStatements: [SIMILAR], userText: '' } }],
      merge: [{ body: {} }],
    });
    const stale = { p0: { text: 'what the server saw before the edit', target: null } };

    await splitAnswer(makeRequest({ autoMergeSimilar: true }), [pieces[0]], stale);

    expect(stub.callsTo('check-similar')).toHaveLength(1);
    expect(bodyOf(stub.callsTo('merge')[0]).targetStatementId).toBe('existing-1');
  });

  it('refuses an edited piece that means nothing, even with auto-merge off', async () => {
    stub.reply({ 'check-similar': [{ status: 400, body: { category: 'meaningless' } }] });
    const beforeEdit = { p0: { text: 'what the server saw before the edit' } };

    const outcome = await splitAnswer(makeRequest(), [pieces[0]], beforeEdit);

    expect(outcome).toEqual({
      status: 'notAdded',
      refusal: { reason: 'moderation', messageKey: moderationMessageKey('meaningless') },
    });
    expect(stub.callsTo('submit')).toHaveLength(0);
  });

  it('does not check an unedited piece again', async () => {
    stub.reply({ submit: [CREATED] });
    const asChecked = { p0: { text: pieceTextOf(pieces[0]) } };

    await splitAnswer(makeRequest(), [pieces[0]], asChecked);

    expect(stub.callsTo('check-similar')).toHaveLength(0);
  });

  it('adds a piece as new when the similarity lookup fails', async () => {
    stub.reply({ 'check-similar': [{ status: 500 }], submit: [CREATED] });

    const outcome = await splitAnswer(makeRequest({ autoMergeSimilar: true }), [pieces[0]], {});

    expect(outcome.status).toBe('added');
    expect(stub.callsTo('merge')).toHaveLength(0);
  });
});

describe('keepAnswerAsOne', () => {
  const choice = (similarStatements: Statement[]): SplitChoice => ({
    type: 'split',
    pieces: [],
    pieceTargets: {},
    similarStatements,
  });

  it('adds the whole text as new when nothing is similar', async () => {
    stub.reply({ submit: [CREATED] });

    expect(await keepAnswerAsOne(makeRequest(), choice([]))).toEqual({
      status: 'added',
      result: { kind: 'added' },
    });
  });

  it('turns into the similar choice when a similar answer exists and auto-merge is off', async () => {
    expect(await keepAnswerAsOne(makeRequest(), choice([SIMILAR]))).toEqual({
      status: 'needsChoice',
      choice: { type: 'similar', similarStatements: [SIMILAR] },
    });
  });

  it('merges when a similar answer exists and auto-merge is on', async () => {
    stub.reply({ merge: [{ body: {} }] });

    expect(await keepAnswerAsOne(makeRequest({ autoMergeSimilar: true }), choice([SIMILAR]))).toEqual({
      status: 'added',
      result: { kind: 'merged' },
    });
  });
});
