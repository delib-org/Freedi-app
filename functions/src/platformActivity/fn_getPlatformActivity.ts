import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { functionConfig, PLATFORM_ACTIVITY_DAYS } from '@freedi/shared-types';
import type {
	GetPlatformActivityRequest,
	PlatformActivity,
	PlatformActivityDays,
} from '@freedi/shared-types';
import { ALLOWED_ORIGINS } from '../config/cors';
import { db } from '../db';
import { logError } from '../utils/errorHandling';
import { isSystemAdmin } from '../utils/httpAuth';
import { readAppOpens } from './appOpens';
import { readActivity } from './readActivity';
import { summarizeActivity } from './summarizeActivity';

const DAY_MS = 24 * 60 * 60 * 1000;
/** One reading may cost tens of thousands of documents, so it serves a few minutes. */
const CACHE_MS = 5 * 60 * 1000;
const MAX_GROUPS = 500;

/** Kept in memory only: `adminStats` is readable by every signed-in user, and titles are not. */
const readings = new Map<
	PlatformActivityDays,
	{ at: number; activity: Promise<PlatformActivity> }
>();

async function buildActivity(days: PlatformActivityDays, now: number): Promise<PlatformActivity> {
	const since = now - days * DAY_MS;
	const [{ events, groupDetails, isPartial }, opens] = await Promise.all([
		readActivity(db, since),
		readAppOpens(db, since),
	]);
	const { apps, groups } = summarizeActivity(events, groupDetails);

	return {
		days,
		generatedAt: now,
		apps,
		opens,
		groups: groups.slice(0, MAX_GROUPS),
		totalGroups: groups.length,
		isPartial,
	};
}

function cachedActivity(days: PlatformActivityDays): Promise<PlatformActivity> {
	const now = Date.now();
	const cached = readings.get(days);
	if (cached && now - cached.at < CACHE_MS) return cached.activity;

	const activity = buildActivity(days, now);
	readings.set(days, { at: now, activity });
	activity.catch(() => readings.delete(days));

	return activity;
}

/** Which apps and groups were active in the last 1, 7 or 30 days. System admins only. */
export const getPlatformActivity = onCall<GetPlatformActivityRequest>(
	{ ...functionConfig, cors: [...ALLOWED_ORIGINS], memory: '1GiB', maxInstances: 2 },
	async (request): Promise<PlatformActivity> => {
		const uid = request.auth?.uid;
		if (!uid) throw new HttpsError('unauthenticated', 'Sign in first');
		if (!(await isSystemAdmin(uid))) {
			throw new HttpsError('permission-denied', 'Only a system admin can see platform activity');
		}

		const days = request.data?.days;
		if (!PLATFORM_ACTIVITY_DAYS.includes(days)) {
			throw new HttpsError(
				'invalid-argument',
				`days must be one of ${PLATFORM_ACTIVITY_DAYS.join(', ')}`,
			);
		}

		try {
			return await cachedActivity(days);
		} catch (error) {
			logError(error, {
				operation: 'platformActivity.getPlatformActivity',
				userId: uid,
				metadata: { days },
			});
			throw new HttpsError('internal', 'Could not read the activity');
		}
	},
);
