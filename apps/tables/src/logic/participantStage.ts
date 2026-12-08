import type { TableAssignmentMode, TableAssignmentStatus } from '@freedi/shared-types';
import type { RegistrationLoss } from '@/logic/localDraft';

/**
 * What the assignment link shows (IA section 7):
 *  - notOpen: registration has not opened yet;
 *  - name: step 1, the person types a full name;
 *  - waiting / waitingClosed: registered, tables not published yet, before and after closing;
 *  - arrive / waitingHere (sessions whose arrival started): registered and not yet here ("I'm here"),
 *    and here, waiting for the tables; arranging: not registered while the host arranges (ranked preview);
 *  - cancelled: this browser cancelled its registration;
 *  - removed: this browser's registration is gone and it did not cancel it (the host
 *    removed it, or the person continued by full name on another device);
 *  - waitingForSeat: registered after the tables were published and not seated yet: the host
 *    will seat them (a latecomer);
 *  - checkingSeat: published and registered, the published run is still being read;
 *  - closedNotRegistered: registration is closed and the person never registered;
 *  - myTable: tables are published, or in free mode the person already sits at one;
 *  - ended: the assignment is over.
 */
export type ParticipantStage =
	| 'notOpen'
	| 'name'
	| 'waiting'
	| 'waitingHere'
	| 'arrive'
	| 'arranging'
	| 'waitingClosed'
	| 'cancelled'
	| 'removed'
	| 'waitingForSeat'
	| 'checkingSeat'
	| 'closedNotRegistered'
	| 'myTable'
	| 'ended';

export interface StageInput {
	status: TableAssignmentStatus;
	mode: TableAssignmentMode;
	registered: boolean;
	/** Direct mode: the person already sits at a table. */
	hasChosenTable: boolean;
	/** Why a registration this browser held no longer exists; null when none is missing. */
	lost: RegistrationLoss | null;
	/** Published ranked run: does the person sit at one of its tables? Null while unknown. */
	seated: boolean | null;
	/** The host started arrival: only people who arrived are seated. */
	arrivalStarted?: boolean;
	/** This registration confirmed arrival. */
	arrived?: boolean;
}

function stageWithoutRegistration(
	status: TableAssignmentStatus,
	lost: RegistrationLoss | null,
	arrivalStarted: boolean,
): ParticipantStage {
	if (lost) return lost;
	// While the host arranges a ranked session, a person who is not registered waits a moment.
	if (arrivalStarted && status === 'registrationClosed') return 'arranging';

	// Latecomers may register after publishing; only a closed registration is shut.
	return status === 'registrationOpen' || status === 'published' ? 'name' : 'closedNotRegistered';
}

function stageInPublished(
	mode: TableAssignmentMode,
	seated: boolean | null,
	mustArrive: boolean,
): ParticipantStage {
	if (mode === 'direct' || seated === true) return 'myTable';
	if (seated === false) return mustArrive ? 'arrive' : 'waitingForSeat';

	return 'checkingSeat';
}

export function participantStage({
	status,
	mode,
	registered,
	hasChosenTable,
	lost,
	seated,
	arrivalStarted = false,
	arrived = false,
}: StageInput): ParticipantStage {
	if (status === 'draft') return 'notOpen';
	if (status === 'ended') return 'ended';
	if (!registered) return stageWithoutRegistration(status, lost, arrivalStarted);
	if (mode === 'direct' && hasChosenTable) return 'myTable';
	const mustArrive = arrivalStarted && !arrived;

	if (status === 'published') return stageInPublished(mode, seated, mustArrive);
	if (status === 'registrationOpen') {
		if (!arrivalStarted) return 'waiting';

		return mustArrive ? 'arrive' : 'waitingHere';
	}

	return mustArrive ? 'arrive' : 'waitingClosed';
}
