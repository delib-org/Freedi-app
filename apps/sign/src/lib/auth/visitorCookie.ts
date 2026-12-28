/**
 * The signed value of the `_uid` cookie: `anon_<time>_<random>.<signature>`.
 *
 * An anonymous visitor's id is public: it is the `creatorId` of what they
 * wrote. Signed, it cannot be put in a cookie by someone who read it there.
 * Web Crypto only, because the edge middleware runs this too.
 */
const ANONYMOUS_ID = /^anon_\d+_[a-z0-9]+$/;
const LOCAL_SECRET = 'local-development-visitors';
const PURPOSE = 'sign-visitor:';
const ALGORITHM = { name: 'HMAC', hash: 'SHA-256' } as const;
const RANDOM_BYTES = 8;
const HEX = 16;

export function isAnonymousId(value: string | null | undefined): value is string {
  return typeof value === 'string' && ANONYMOUS_ID.test(value);
}

/** Null in production without a secret: then no visitor id is given or accepted. */
function visitorSecret(): string | null {
  const secret = process.env.SIGN_VISITOR_SECRET || process.env.FIREBASE_PRIVATE_KEY;
  if (secret) return secret;

  return process.env.NODE_ENV === 'production' ? null : LOCAL_SECRET;
}

async function signingKey(): Promise<CryptoKey | null> {
  const secret = visitorSecret();
  if (!secret) return null;

  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), ALGORITHM, false, ['sign', 'verify']);
}

const messageOf = (id: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(`${PURPOSE}${id}`);

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(HEX).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(hex.match(/[0-9a-f]{2}/g) ?? [], (pair) => parseInt(pair, HEX));
}

export function newAnonymousId(): string {
  return `anon_${Date.now()}_${toHex(crypto.getRandomValues(new Uint8Array(RANDOM_BYTES)))}`;
}

export async function signVisitorId(id: string): Promise<string | null> {
  const key = await signingKey();
  if (!key) return null;

  return `${id}.${toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, messageOf(id))))}`;
}

/** The id in a cookie this server signed, or null. */
export async function readVisitorCookie(value: string | null | undefined): Promise<string | null> {
  const [id, signature, ...rest] = (value ?? '').split('.');
  if (!isAnonymousId(id) || !signature || rest.length > 0) return null;
  const key = await signingKey();
  if (!key) return null;

  return (await crypto.subtle.verify('HMAC', key, fromHex(signature), messageOf(id))) ? id : null;
}
