import { setCustomDisplayName } from '@/lib/store';
import { classSaveName, isNameTaken } from '@/lib/classroom/api';
import { ensureMemberSubscription } from '@/lib/classroom/studentWrites';
import { gateMemory } from '@/lib/classroom/arrivalActions';

/**
 * A student names themself once in a lesson (the device remembers it for the next one) and
 * the teacher's roster shows it. The server writes it onto the member subscription's
 * `user.displayName`, because only it can tell that no classmate has the name already. The
 * device keeps the name only AFTER that succeeded (Trello dZQmKXRY).
 */
export async function saveMyName(
	mainId: string,
	rawName: string,
	{ change }: { change?: boolean } = {},
): Promise<void> {
	const name = rawName.trim();
	if (!name) return;
	try {
		await ensureMemberSubscription(mainId);
		const saved = await classSaveName({ mainId, name, ...(change ? { change } : {}) });
		setCustomDisplayName(saved.name);
		// In again from a phone whose seat had moved: a later move is told again.
		gateMemory.reenter = false;
	} catch (error) {
		if (!isNameTaken(error)) console.error('[Classroom] saveMyName failed:', error);
		throw error;
	}
}
