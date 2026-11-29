import { NextResponse } from 'next/server';
import { getWarmTargets, warmCloudFunctions } from '@/lib/api/warmCloudFunctions';

export const dynamic = 'force-dynamic';

/**
 * POST /api/statements/warm
 * Fired (and not awaited) by the "Add your idea" modal when it opens, so the
 * suggestion functions boot while the participant types. Needs no identity:
 * it sends no data, and the pings are throttled per function.
 */
export async function POST() {
  const warmed = await warmCloudFunctions(getWarmTargets(process.env));

  return NextResponse.json({ ok: true, warmed: warmed.length });
}
