/**
 * @jest-environment node
 */
import { isAnonymousId, newAnonymousId, readVisitorCookie, signVisitorId } from '../visitorCookie';

const ID = 'anon_1700000000000_abc123def';
const environment = { ...process.env };

afterEach(() => {
  process.env = { ...environment };
});

describe('visitorCookie', () => {
  it('reads back what it signed', async () => {
    const id = newAnonymousId();
    expect(isAnonymousId(id)).toBe(true);
    expect(await readVisitorCookie(await signVisitorId(id))).toBe(id);
  });

  it('refuses an id copied from a comment, and a signature of another id', async () => {
    const [, signature] = ((await signVisitorId(ID)) as string).split('.');
    for (const forged of [ID, `${ID}.`, `${ID}.00`, `anon_1_zzz.${signature}`, `${ID}.${signature}.x`, '', undefined]) {
      expect(await readVisitorCookie(forged)).toBeNull();
    }
  });

  it('refuses a cookie signed with another secret', async () => {
    process.env.SIGN_VISITOR_SECRET = 'one';
    const cookie = await signVisitorId(ID);
    process.env.SIGN_VISITOR_SECRET = 'two';
    expect(await readVisitorCookie(cookie)).toBeNull();
  });

  it('gives and accepts nothing in production without a secret', async () => {
    const cookie = await signVisitorId(ID);
    process.env = { ...environment, NODE_ENV: 'production', SIGN_VISITOR_SECRET: '', FIREBASE_PRIVATE_KEY: '' };
    expect(await signVisitorId(ID)).toBeNull();
    expect(await readVisitorCookie(cookie)).toBeNull();
  });
});
