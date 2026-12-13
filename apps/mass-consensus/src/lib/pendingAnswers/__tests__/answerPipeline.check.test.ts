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

import { submitRating } from '@/controllers/swipeController';
import { ADD_OPTION_CODES } from '@/constants/common';
import { checkAnswer } from '../answerPipeline';
import {
  CREATED,
  PIECES,
  QUESTION_ID,
  SIMILAR,
  TEXT,
  bodyOf,
  installFetchStub,
  makeRequest,
  prepared,
  type FetchStub,
  type Reply,
  type Route,
} from './pipelineTestKit';

const mockSubmitRating = submitRating as jest.MockedFunction<typeof submitRating>;

let stub: FetchStub;

beforeEach(() => {
  jest.clearAllMocks();
  stub = installFetchStub();
});

describe('checkAnswer', () => {
  it('adds the answer as new when nothing is similar and it is one answer', async () => {
    stub.reply({ prepare: [prepared()], submit: [CREATED] });
    const onSaving = jest.fn();

    const outcome = await checkAnswer(makeRequest(), { onSaving });

    expect(outcome).toEqual({ status: 'added', result: { kind: 'added' } });
    expect(onSaving).toHaveBeenCalledTimes(1);
    expect(bodyOf(stub.callsTo('submit')[0])).toEqual({
      solutionText: TEXT,
      existingStatementId: null,
      surveyId: 's1',
    });
  });

  it('asks the participant when a similar answer exists and auto-merge is off', async () => {
    stub.reply({ prepare: [prepared({ similar: [SIMILAR] })] });
    const onSaving = jest.fn();

    const outcome = await checkAnswer(makeRequest(), { onSaving });

    expect(outcome).toEqual({
      status: 'needsChoice',
      choice: { type: 'similar', similarStatements: [SIMILAR] },
    });
    expect(onSaving).not.toHaveBeenCalled();
    expect(stub.callsTo('submit')).toHaveLength(0);
  });

  it('merges automatically and records the author\'s +1 when auto-merge is on', async () => {
    stub.reply({ prepare: [prepared({ similar: [SIMILAR] })], merge: [{ body: { statementId: 'merged-1' } }] });

    const outcome = await checkAnswer(makeRequest({ autoMergeSimilar: true }));

    expect(outcome).toEqual({ status: 'added', result: { kind: 'merged' } });
    expect(bodyOf(stub.callsTo('merge')[0])).toEqual({
      targetStatementId: 'existing-1',
      solutionText: TEXT,
      autoMerge: true,
      surveyId: 's1',
    });
    expect(mockSubmitRating).toHaveBeenCalledWith(QUESTION_ID, 'merged-1', 1, 'u1', 'Dana', 's1');
  });

  it('keeps the merge when the author\'s +1 fails', async () => {
    stub.reply({ prepare: [prepared({ similar: [SIMILAR] })], merge: [{ body: {} }] });
    mockSubmitRating.mockRejectedValueOnce(new Error('rating failed'));

    const outcome = await checkAnswer(makeRequest({ autoMergeSimilar: true }));

    expect(outcome).toEqual({ status: 'added', result: { kind: 'merged' } });
  });

  it('adds the answer as new, with no +1, when the server refuses the automatic merge as a different idea', async () => {
    stub.reply({
      prepare: [prepared({ similar: [SIMILAR] })],
      merge: [{ status: 409, body: { notSameIdea: true } }],
      submit: [CREATED],
    });

    const outcome = await checkAnswer(makeRequest({ autoMergeSimilar: true }));

    expect(outcome).toEqual({ status: 'added', result: { kind: 'added' } });
    expect(stub.callsTo('submit')).toHaveLength(1);
    expect(mockSubmitRating).not.toHaveBeenCalled();
  });

  it('offers the split choice when several answers are found and auto-split is off', async () => {
    stub.reply({ prepare: [prepared({ multiple: true, similar: [SIMILAR] })] });

    const outcome = await checkAnswer(makeRequest());

    expect(outcome.status).toBe('needsChoice');
    if (outcome.status !== 'needsChoice' || outcome.choice.type !== 'split') throw new Error('expected split');
    expect(outcome.choice.pieces.map((piece) => piece.title)).toEqual(['Build a park', 'Fix the roads']);
    expect(outcome.choice.similarStatements).toEqual([SIMILAR]);
  });

  it('splits without asking when auto-split is on, one piece at a time', async () => {
    stub.reply({ prepare: [prepared({ multiple: true })], submit: [CREATED] });

    const outcome = await checkAnswer(makeRequest({ autoSplitMultiSuggestions: true }));

    expect(outcome).toEqual({ status: 'added', result: { kind: 'addedMany', count: 2 } });
    expect(stub.callsTo('submit').map((init) => bodyOf(init).solutionText)).toEqual([
      'Build a park: A green place for everyone',
      'Fix the roads: Repair the main streets',
    ]);
  });

  it('falls back to the split choice when an automatic split would send a piece the server refuses', async () => {
    stub.reply({ prepare: [prepared({ multiple: true })] });

    const outcome = await checkAnswer(makeRequest({ autoSplitMultiSuggestions: true, minWords: 20 }));

    expect(outcome.status).toBe('needsChoice');
    expect(stub.callsTo('submit')).toHaveLength(0);
  });

  it('merges a split piece into the target the server already found, and adds the other as new', async () => {
    stub.reply({
      prepare: [
        prepared({
          multiple: true,
          pieces: [{ similarStatements: [SIMILAR], userText: '' }, { similarStatements: [], userText: '' }],
        }),
      ],
      merge: [{ body: { statementId: 'existing-1' } }],
      submit: [CREATED],
    });

    const outcome = await checkAnswer(
      makeRequest({ autoSplitMultiSuggestions: true, autoMergeSimilar: true }),
    );

    expect(outcome).toEqual({ status: 'added', result: { kind: 'addedMany', count: 2 } });
    expect(bodyOf(stub.callsTo('prepare')[0]).checkPieces).toBe(true);
    expect(stub.callsTo('merge')).toHaveLength(1);
    expect(stub.callsTo('submit')).toHaveLength(1);
    expect(stub.callsTo('check-similar')).toHaveLength(0);
  });

  it('reports a moderation refusal with the category message', async () => {
    stub.reply({ prepare: [{ status: 400, body: { ok: false, category: 'profanity' } }] });

    const outcome = await checkAnswer(makeRequest());

    expect(outcome).toEqual({
      status: 'notAdded',
      refusal: {
        reason: 'moderation',
        messageKey: "Let's keep it friendly — could you rephrase that without the strong language?",
      },
    });
  });

  it('reports that adding is closed when prepare answers ADD_DISABLED', async () => {
    stub.reply({ prepare: [{ status: 403, body: { ok: false, code: ADD_OPTION_CODES.DISABLED } }] });

    const outcome = await checkAnswer(makeRequest());

    expect(outcome).toEqual({ status: 'notAdded', refusal: { reason: 'addDisabled' } });
  });

  it('reports the answer limit when prepare answers 403', async () => {
    stub.reply({ prepare: [{ status: 403, body: { ok: false } }] });

    expect(await checkAnswer(makeRequest())).toEqual({ status: 'notAdded', refusal: { reason: 'limit' } });
  });

  it('reports a network failure when the request cannot be sent', async () => {
    stub.mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

    expect(await checkAnswer(makeRequest())).toEqual({ status: 'notAdded', refusal: { reason: 'network' } });
  });

  describe('older two-call path', () => {
    const similarFound: Reply = { body: { ok: true, similarStatements: [SIMILAR], userText: TEXT } };
    const nothingSimilar: Reply = { body: { ok: true, similarStatements: [], userText: TEXT } };
    const oneAnswer: Reply = { body: { ok: true, isMultipleSuggestions: false, suggestions: [] } };

    it.each([404, 500, 503])('is used when prepare answers %d', async (status) => {
      stub.reply({ prepare: [{ status }], 'detect-multi': [oneAnswer], 'check-similar': [similarFound] });

      const outcome = await checkAnswer(makeRequest());

      expect(outcome).toEqual({
        status: 'needsChoice',
        choice: { type: 'similar', similarStatements: [SIMILAR] },
      });
    });

    it('is used when prepare answers ok: false', async () => {
      stub.reply({
        prepare: [{ body: { ok: false } }],
        'detect-multi': [oneAnswer],
        'check-similar': [nothingSimilar],
        submit: [CREATED],
      });

      expect((await checkAnswer(makeRequest())).status).toBe('added');
    });

    it('offers the split choice from detect-multi', async () => {
      stub.reply({
        prepare: [{ status: 404 }],
        'detect-multi': [{ body: { ok: true, isMultipleSuggestions: true, suggestions: PIECES } }],
        'check-similar': [nothingSimilar],
      });

      const outcome = await checkAnswer(makeRequest());

      expect(outcome.status === 'needsChoice' && outcome.choice.type).toBe('split');
    });

    it('treats a failed detect-multi as one answer', async () => {
      stub.reply({
        prepare: [{ status: 404 }],
        'detect-multi': [{ status: 500 }],
        'check-similar': [nothingSimilar],
        submit: [CREATED],
      });

      expect(await checkAnswer(makeRequest())).toEqual({ status: 'added', result: { kind: 'added' } });
    });

    it.each<[Route, number, string]>([
      ['check-similar', 400, 'moderation'],
      ['check-similar', 403, 'limit'],
      ['detect-multi', 400, 'moderation'],
    ])('reports a refusal from %s %d as %s', async (route, status, reason) => {
      stub.reply({
        prepare: [{ status: 404 }],
        'detect-multi': [oneAnswer],
        'check-similar': [nothingSimilar],
        [route]: [{ status, body: {} }],
      });

      const outcome = await checkAnswer(makeRequest());

      expect(outcome.status === 'notAdded' && outcome.refusal.reason).toBe(reason);
    });

    it('reports a network failure when check-similar breaks', async () => {
      stub.reply({ prepare: [{ status: 404 }], 'detect-multi': [oneAnswer], 'check-similar': [{ status: 500 }] });

      expect(await checkAnswer(makeRequest())).toEqual({ status: 'notAdded', refusal: { reason: 'network' } });
    });
  });
});
