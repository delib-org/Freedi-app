import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { functionConfig } from '@freedi/shared-types';
import { logError } from '../../utils/errorHandling';
import { synthesisFlags } from '../featureFlags';
import { recoverMissedOptions } from './recoverMissedOptions';

/** Re-queues options whose live-synth trigger died. See `recoverMissedOptions`. */
export const fn_synthesisRecover = onSchedule(
	{
		schedule: 'every 5 minutes',
		timeZone: 'UTC',
		...functionConfig,
		timeoutSeconds: 240,
		memory: '512MiB',
		maxInstances: 1,
	},
	async () => {
		if (!synthesisFlags.liveSynth) return;
		try {
			const result = await recoverMissedOptions();
			if (result.scanned > 0) logger.info('synthesis.recover.summary', { ...result });
		} catch (error) {
			logError(error, { operation: 'synthesis.fn_synthesisRecover' });
		}
	},
);
