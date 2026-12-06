/**
 * @jest-environment node
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from 'firebase-admin/auth';
import { postToCloudFunction } from '@/lib/api/cloudFunction';
import { PHRASING_HELP } from '@/constants/common';
import { checkVerifiedUidLimit } from '@/lib/utils/verifiedUidRateLimit';
import { POST } from '../../../../app/api/ai/phrase-answer/route';

jest.mock('firebase-admin/auth', () => ({ getAuth: jest.fn() }));
jest.mock('@/lib/firebase/admin', () => ({
  initializeFirebaseAdmin: jest.fn(),
  getFirestoreAdmin: jest.fn(),
}));
jest.mock('@/lib/api/cloudFunction', () => ({ postToCloudFunction: jest.fn() }));
jest.mock('@/lib/utils/verifiedUidRateLimit', () => ({
  AI_UID_RATE_LIMIT: { phraseAnswer: { action: 'ai-phrase-answer' } },
  checkVerifiedUidLimit: jest.fn(),
}));
jest.mock('@/lib/utils/rateLimit', () => ({
  RATE_LIMITS: { SENSITIVE: {} },
  checkRateLimit: () => null,
}));
const mockLogError = jest.fn();
jest.mock('@/lib/utils/errorHandling', () => ({
  ...jest.requireActual('@/lib/utils/errorHandling'),
  logError: (...args: unknown[]) => mockLogError(...args),
}));

const ENDPOINT = 'https://region-project.cloudfunctions.net/findSimilarStatements';
const AUTHORIZATION = 'Bearer good-token';
const verifyIdToken = jest.fn();
const post = postToCloudFunction as jest.Mock;

function request(body: unknown, headers: Record<string, string> = { authorization: AUTHORIZATION }) {
  return new NextRequest('http://localhost/api/ai/phrase-answer', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/ai/phrase-answer', () => {
  const originalEndpoint = process.env.CHECK_SIMILARITIES_ENDPOINT;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.CHECK_SIMILARITIES_ENDPOINT = ENDPOINT;
    (getAuth as jest.Mock).mockReturnValue({ verifyIdToken });
    verifyIdToken.mockResolvedValue({ uid: 'caller-uid' });
    (checkVerifiedUidLimit as jest.Mock).mockResolvedValue(null);
    post.mockResolvedValue({
      kind: 'json',
      status: 200,
      ok: true,
      data: { improvedTitle: ' Close Main Street to cars. ' },
    });
  });

  afterAll(() => {
    process.env.CHECK_SIMILARITIES_ENDPOINT = originalEndpoint;
  });

  it('refuses a request without a token and calls nothing', async () => {
    const response = await POST(request({ title: 'close main street' }, {}));

    expect(response.status).toBe(401);
    expect(post).not.toHaveBeenCalled();
  });

  it('refuses a caller over the per-uid AI limit', async () => {
    (checkVerifiedUidLimit as jest.Mock).mockResolvedValue(
      NextResponse.json({ error: 'Too many requests' }, { status: 429 })
    );

    const response = await POST(request({ title: 'close main street' }));

    expect(response.status).toBe(429);
    expect(checkVerifiedUidLimit).toHaveBeenCalledWith('caller-uid', { action: 'ai-phrase-answer' });
    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing title', {}],
    ['an empty title', { title: '   ' }],
    ['a title that is not text', { title: 42 }],
    ['a title over the limit', { title: 'x'.repeat(PHRASING_HELP.MAX_INPUT_LENGTH + 1) }],
    ['a body that is not JSON', 'not json'],
  ])('answers 400 for %s', async (_name, body) => {
    const response = await POST(request(body));

    expect(response.status).toBe(400);
    expect(post).not.toHaveBeenCalled();
  });

  it('forwards to improveSuggestion in mode "phrasing" with the caller token', async () => {
    const response = await POST(
      request({ title: '  close main st NOW!!!  ', parentTitle: 'How do we calm traffic?', mode: 'other', userId: 'victim' })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ improvedTitle: 'Close Main Street to cars.' });
    expect(post).toHaveBeenCalledWith(
      'https://region-project.cloudfunctions.net/improveSuggestion',
      { mode: 'phrasing', title: 'close main st NOW!!!', parentTitle: 'How do we calm traffic?' },
      { authorization: AUTHORIZATION }
    );
  });

  it('leaves the question out when there is none', async () => {
    await POST(request({ title: 'close main street', parentTitle: '  ' }));

    expect(post.mock.calls[0][1]).toEqual({ mode: 'phrasing', title: 'close main street' });
  });

  it('answers 503 when the function is unavailable or not configured', async () => {
    post.mockResolvedValueOnce({ kind: 'unavailable', status: 500, attempts: 2, preview: '<html>' });
    expect((await POST(request({ title: 'close main street' }))).status).toBe(503);

    delete process.env.CHECK_SIMILARITIES_ENDPOINT;
    expect((await POST(request({ title: 'close main street' }))).status).toBe(503);

    expect(mockLogError).toHaveBeenCalledTimes(2);
    expect(mockLogError.mock.calls[0][1]).toMatchObject({ operation: 'api.phraseAnswer', userId: 'caller-uid' });
  });

  it("passes on the function's refusal status", async () => {
    post.mockResolvedValue({ kind: 'json', status: 429, ok: false, data: { error: 'limit reached' } });

    expect((await POST(request({ title: 'close main street' }))).status).toBe(429);
  });

  it('answers 500 when the function returns no wording or the call throws', async () => {
    post.mockResolvedValueOnce({ kind: 'json', status: 200, ok: true, data: {} });
    expect((await POST(request({ title: 'close main street' }))).status).toBe(500);

    post.mockRejectedValueOnce(new Error('network'));
    expect((await POST(request({ title: 'close main street' }))).status).toBe(500);
  });
});
