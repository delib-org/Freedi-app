import { Collections } from '@freedi/shared-types';
import { db, doc, updateDoc } from '../firebase';
import { captureException } from '../sentry';
import { ensureMemberSubscription } from '../classroom/studentWrites';

/** Tells the teacher's status line that this phone holds the whole game. Written once per student. */
export async function markPhoneReady(mainId: string): Promise<void> {
	try {
		const sub = await ensureMemberSubscription(mainId);
		if (typeof sub.needsReadyAt === 'number') return;
		await updateDoc(doc(db, Collections.statementsSubscribe, sub.statementsSubscribeId), {
			needsReadyAt: Date.now(),
		});
	} catch (error) {
		// Only the teacher's "ready" count is short by one: the game itself is not held back.
		captureException(error, { operation: 'needs.markPhoneReady', mainId });
	}
}
