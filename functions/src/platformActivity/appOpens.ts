import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { AppOpens, Collections, OPENS_ONLY_APPS, PlatformApp } from '@freedi/shared-types';

const HOUR_MS = 60 * 60 * 1000;

const startOfHour = (at: number): number => at - (at % HOUR_MS);

/** The app a request names, or null when it is not one that is counted by openings. */
export function openedApp(body: unknown): PlatformApp | null {
	const name = Buffer.isBuffer(body) ? body.toString('utf8') : body;

	return OPENS_ONLY_APPS.find((app) => app === name) ?? null;
}

/** One document per app and hour: enough for "last 24 hours", and nothing about who. */
export async function recordAppOpen(db: Firestore, app: PlatformApp, now: number): Promise<void> {
	const hour = startOfHour(now);
	await db
		.collection(Collections.appOpens)
		.doc(`${app}_${hour}`)
		.set({ app, hour, opens: FieldValue.increment(1), lastOpened: now }, { merge: true });
}

/** Openings since `since`, to the hour. An app that was never counted yet is left out. */
export async function readAppOpens(db: Firestore, since: number): Promise<AppOpens[]> {
	const opens = db.collection(Collections.appOpens);
	const [first, recent] = await Promise.all([
		opens.orderBy('hour').limit(1).get(),
		opens.where('hour', '>=', startOfHour(since)).get(),
	]);
	if (first.empty) return [];
	const countedSince = first.docs[0].data().hour as number;

	return OPENS_ONLY_APPS.map((app) => {
		const hours = recent.docs.map((doc) => doc.data()).filter((hour) => hour.app === app);

		return {
			app,
			opens: hours.reduce((sum, hour) => sum + (hour.opens as number), 0),
			lastOpened: Math.max(0, ...hours.map((hour) => hour.lastOpened as number)),
			countedSince,
		};
	});
}
