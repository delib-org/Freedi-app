/**
 * @jest-environment node
 */
import { getAuthAdmin, getFirestoreAdmin } from '@/lib/firebase/admin';
import { logError } from '@/lib/utils/errorHandling';
import {
  hashSessionCookie,
  isSessionCookieRevoked,
  REVOKED_SESSIONS_COLLECTION,
  revokeSessionCookie,
} from '../revokedSessions';

jest.mock('@/lib/firebase/admin', () => ({
  getAuthAdmin: jest.fn(),
  getFirestoreAdmin: jest.fn(),
}));
jest.mock('@/lib/utils/errorHandling', () => ({ logError: jest.fn() }));

const EXP_SECONDS = 1_800_000_000;
const verifySessionCookie = jest.fn();
const set = jest.fn();
const get = jest.fn();
const doc = jest.fn(() => ({ set, get }));
const collection = jest.fn(() => ({ doc }));

describe('revokedSessions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getAuthAdmin as jest.Mock).mockReturnValue({ verifySessionCookie });
    (getFirestoreAdmin as jest.Mock).mockReturnValue({ collection });
    verifySessionCookie.mockResolvedValue({ uid: 'u1', exp: EXP_SECONDS });
    set.mockResolvedValue(undefined);
  });

  it('hashes the cookie, never stores it', () => {
    const hash = hashSessionCookie('secret-cookie');

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('secret-cookie');
  });

  describe('revokeSessionCookie', () => {
    it('records the cookie hash until the cookie would expire', async () => {
      await revokeSessionCookie('signed');

      expect(collection).toHaveBeenCalledWith(REVOKED_SESSIONS_COLLECTION);
      expect(doc).toHaveBeenCalledWith(hashSessionCookie('signed'));
      const entry = set.mock.calls[0][0];
      expect(entry.uid).toBe('u1');
      expect(entry.expiresAt).toBe(EXP_SECONDS * 1000);
      expect(entry.deleteAt.toMillis()).toBe(EXP_SECONDS * 1000);
      expect(JSON.stringify(entry)).not.toContain('signed');
    });

    it('does nothing without a cookie', async () => {
      await revokeSessionCookie(undefined);

      expect(verifySessionCookie).not.toHaveBeenCalled();
      expect(set).not.toHaveBeenCalled();
    });

    it('skips a cookie that no longer verifies, quietly', async () => {
      verifySessionCookie.mockRejectedValue({ code: 'auth/session-cookie-expired' });

      await revokeSessionCookie('old');

      expect(set).not.toHaveBeenCalled();
      expect(logError).not.toHaveBeenCalled();
    });

    it('logs, without throwing, when the write fails', async () => {
      set.mockRejectedValue(new Error('unavailable'));

      await expect(revokeSessionCookie('signed')).resolves.toBeUndefined();
      expect(logError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ userId: 'u1' }));
    });
  });

  describe('isSessionCookieRevoked', () => {
    it('is true for a signed-out cookie', async () => {
      get.mockResolvedValue({ exists: true });

      expect(await isSessionCookieRevoked('signed')).toBe(true);
      expect(doc).toHaveBeenCalledWith(hashSessionCookie('signed'));
    });

    it('is false for a live cookie', async () => {
      get.mockResolvedValue({ exists: false });

      expect(await isSessionCookieRevoked('signed')).toBe(false);
    });

    it('fails closed when the lookup fails', async () => {
      get.mockRejectedValue(new Error('unavailable'));

      expect(await isSessionCookieRevoked('signed')).toBe(true);
      expect(logError).toHaveBeenCalled();
    });
  });
});
