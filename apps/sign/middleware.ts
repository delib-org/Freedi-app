import { NextRequest, NextResponse } from 'next/server';
import { SECURE_UID_COOKIE } from './src/lib/auth/sessionCookies';
import { isAnonymousId, newAnonymousId, readVisitorCookie, signVisitorId } from './src/lib/auth/visitorCookie';

const LEGACY_UID_COOKIE = 'userId';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

/**
 * Make sure every visitor has an anonymous id, signed by this server, in `_uid`.
 *
 * This is a placeholder for first paint and for visitors without Firebase, and
 * the server treats it as low-privilege only (src/lib/auth/requestIdentity.ts).
 *
 * It must never hold a real account's uid. It used to copy the JS-writable
 * `userId` cookie into `_uid`, which made any forged uid look server-issued.
 * Google sign-in now creates a signed session cookie through /api/auth/session
 * instead, and that session always takes priority over `_uid`.
 *
 * A `_uid` without our signature is replaced by a new id, never signed as it
 * is: anonymous ids are public, so an unsigned one proves nothing.
 *
 * The edge runtime cannot verify Firebase session cookies, so verification
 * happens in the Node route handlers and server components.
 */
export async function middleware(request: NextRequest): Promise<NextResponse> {
  if (await readVisitorCookie(request.cookies.get(SECURE_UID_COOKIE)?.value)) {
    return NextResponse.next();
  }

  const legacyUid = request.cookies.get(LEGACY_UID_COOKIE)?.value;
  const isProduction = process.env.NODE_ENV === 'production';
  const anonymousId = newAnonymousId();
  const signedId = await signVisitorId(anonymousId);
  if (!signedId) {
    console.error('[middleware] No secret to sign visitor ids: set SIGN_VISITOR_SECRET');

    return NextResponse.next();
  }

  // Rewrite the incoming cookie too, so a server page rendered on this same
  // request sees the replacement rather than the stale value.
  request.cookies.set(SECURE_UID_COOKIE, signedId);
  const response = NextResponse.next({ request: { headers: request.headers } });

  response.cookies.set(SECURE_UID_COOKIE, signedId, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    maxAge: COOKIE_MAX_AGE,
    path: '/',
  });

  // Also set the legacy cookie for client-side reads, but never overwrite one
  // that carries a real uid, as it does after sign-in.
  if (!legacyUid || isAnonymousId(legacyUid)) {
    response.cookies.set(LEGACY_UID_COOKIE, anonymousId, {
      httpOnly: false,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: COOKIE_MAX_AGE,
      path: '/',
    });
  }

  return response;
}

export const config = {
  // Run on all routes except static files and Next.js internals
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
