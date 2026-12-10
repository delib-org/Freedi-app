/**
 * The unsubscribe link of a Research Mode email. The token in it is the proof,
 * so it needs no sign-in, and it works also after the mode was turned off.
 * Opening the link changes nothing, because mail scanners open links.
 */
import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { Collections, NotificationFrequency, ResearchFollower } from '@freedi/shared-types';
import { getDirection, languages, translate } from '@freedi/shared-i18n';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { emailLanguage, escapeHtml } from '@/lib/researchMode/emailContent';
import { logError } from '@/lib/utils/errorHandling';

const STATUS = { OK: 200, NOT_FOUND: 404, SERVER_ERROR: 500 } as const;

function page(key: string, language: string | undefined, status: number, hasButton = false): NextResponse {
  const chosen = emailLanguage(language);
  const t = (name: string): string => escapeHtml(translate(`researchMode.email.${name}`, languages[chosen]));
  const form = hasButton ? `<form method="post"><button>${t('unsubscribe')}</button></form>` : '';
  const html = `<!DOCTYPE html><html lang="${chosen}" dir="${getDirection(chosen)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="referrer" content="no-referrer"><title>WizCol Sign</title></head><body style="font-family:Arial,sans-serif;max-width:480px;margin:48px auto;padding:0 16px;"><p>${t(key)}</p>${form}</body></html>`;

  return new NextResponse(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function findFollower(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('f') ?? '';
  const token = Buffer.from(request.nextUrl.searchParams.get('t') ?? '');
  if (!id || id.includes('/')) return null;
  const ref = getFirestoreAdmin().collection(Collections.researchFollowers).doc(id);
  const follower = (await ref.get()).data() as ResearchFollower | undefined;
  const expected = Buffer.from(follower?.unsubscribeToken ?? '');
  const isProven = expected.length > 0 && expected.length === token.length && timingSafeEqual(expected, token);

  return follower && isProven ? { ref, follower } : null;
}

async function answer(
  request: NextRequest,
  handle: (found: NonNullable<Awaited<ReturnType<typeof findFollower>>>) => Promise<NextResponse>
): Promise<NextResponse> {
  try {
    const found = await findFollower(request);

    return found ? await handle(found) : page('unsubscribeInvalid', undefined, STATUS.NOT_FOUND);
  } catch (error) {
    logError(error, { operation: 'researchApi.unsubscribe' });

    return page('unsubscribeInvalid', undefined, STATUS.SERVER_ERROR);
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return answer(request, async ({ follower }) => page('unsubscribeAsk', follower.language, STATUS.OK, true));
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  return answer(request, async ({ ref, follower }) => {
    await ref.update({ frequency: NotificationFrequency.NONE, updatedAt: Date.now() });

    return page('unsubscribeDone', follower.language, STATUS.OK);
  });
}
