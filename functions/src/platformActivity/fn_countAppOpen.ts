import { onRequest } from 'firebase-functions/v2/https';
import { functionConfig } from '@freedi/shared-types';
import { db } from '../db';
import { logError } from '../utils/errorHandling';
import { openedApp, recordAppOpen } from './appOpens';

const MINUTE_MS = 60 * 1000;
/** Far above a real minute; it bounds what a script can cost, without storing any address. */
export const MAX_OPENS_PER_MINUTE = 120;

let minute = 0;
let opensThisMinute = 0;

function hasRoom(now: number): boolean {
	const current = Math.floor(now / MINUTE_MS);
	if (current !== minute) {
		minute = current;
		opensThisMinute = 0;
	}
	opensThisMinute += 1;

	return opensThisMinute <= MAX_OPENS_PER_MINUTE;
}

/**
 * Timer and QR report here that they were opened. Public, because they have no
 * accounts; it can only add one to a counter. `maxInstances: 1` is what makes
 * the per-minute limit hold.
 */
export const countAppOpen = onRequest(
	{ region: functionConfig.region, invoker: 'public', memory: '512MiB', maxInstances: 1 },
	async (request, response) => {
		const app = request.method === 'POST' ? openedApp(request.body) : null;
		if (!app) {
			response.status(400).end();

			return;
		}
		const now = Date.now();
		if (hasRoom(now)) {
			try {
				await recordAppOpen(db, app, now);
			} catch (error) {
				logError(error, { operation: 'platformActivity.countAppOpen', metadata: { app } });
			}
		}
		response.status(204).end();
	},
);
