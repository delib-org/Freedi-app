/**
 * @jest-environment node
 */
const save = jest.fn().mockResolvedValue(undefined);
jest.mock('@/lib/firebase/admin', () => ({
  getFirestoreAdmin: () => ({
    collection: () => ({ doc: () => ({ get: async () => ({ data: () => ({}) }), set: save }) }),
  }),
}));
jest.mock('@/lib/auth/requestIdentity', () => ({
  verifyParticipant: async () => ({ userId: 'u1', displayName: 'Dana' }),
  unauthorizedResponse: jest.fn(),
}));
jest.mock('@/lib/utils/verifiedUidRateLimit', () => ({
  AI_UID_RATE_LIMIT: {},
  checkVerifiedUidLimit: async () => null,
}));
const isMeaningless = jest.fn();
jest.mock('@/lib/ai/meaningCheck', () => ({ isMeaningless: (...args: unknown[]) => isMeaningless(...args) }));

import type { NextRequest } from 'next/server';
import { POST } from '../route';

const request = (commentText: string) =>
  ({ json: async () => ({ commentText, suggestionId: 's1', topParentId: 'q1' }) }) as unknown as NextRequest;

beforeEach(() => jest.clearAllMocks());

it('refuses a comment nobody can understand and saves nothing', async () => {
  isMeaningless.mockResolvedValue(true);

  const response = await POST(request('asdf qwer zxcv'));

  expect(response.status).toBe(400);
  expect((await response.json()).category).toBe('meaningless');
  expect(save).not.toHaveBeenCalled();
});

it('saves a comment that means something', async () => {
  isMeaningless.mockResolvedValue(false);

  expect((await POST(request('this costs too much'))).status).toBe(200);
  expect(save).toHaveBeenCalledTimes(1);
});
