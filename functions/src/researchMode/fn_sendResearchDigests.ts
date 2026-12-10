import { getFirestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { functionConfig } from '@freedi/shared-types';
import { deliverDueResearchEmails } from './researchEmails';

const TIMEOUT_SECONDS = 540;
/** Stops taking work before the function is cut off. */
const TIME_BUDGET_MS = 480 * 1000;

export const sendResearchDigests = onSchedule(
	{
		schedule: '5 * * * *',
		timeZone: 'UTC',
		timeoutSeconds: TIMEOUT_SECONDS,
		memory: '512MiB',
		region: functionConfig.region,
	},
	async (): Promise<void> => {
		const startedAt = Date.now();
		await deliverDueResearchEmails(
			getFirestore(),
			startedAt,
			() => Date.now() - startedAt < TIME_BUDGET_MS,
		);
	},
);
