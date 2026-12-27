import { classState } from '@/lib/classroom/classState';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { t } from '@/lib/i18n';
import type { Waited } from './StillWorking';

/**
 * The students still waited for at a step, in the roster's order (by name, so it says nothing
 * about sides). One whose phone never finished loading the game is marked, so the teacher knows
 * the phone needs help and not the student. Null while the class list is not read.
 */
export function waitedStudents(isWaited: (uid: string) => boolean): Waited[] | null {
	if (!classState.rosterLoaded) return null;
	const ready = new Set(
		classState.roster
			.filter((sub) => typeof sub.needsReadyAt === 'number')
			.map((sub) => sub.userId),
	);

	return rosterStudents(classState.roster)
		.filter(({ uid }) => isWaited(uid))
		.map(({ uid, name }) => ({
			key: uid,
			name,
			detail: ready.has(uid) ? undefined : t('needs.waited.phone'),
		}));
}
