import type {
	ClassArriveByNameResponse,
	ClassNameAnswer,
	ClassNameChoice,
} from '@freedi/shared-types';

/**
 * The name gate of a connected lesson (IA tables-class-bridge 5.2): the student
 * writes the full name "as registered" and `classArriveByName` answers with one
 * of six outcomes. This file is the whole decision of what the screen does next,
 * with no Firebase and no DOM, so every outcome can be tested.
 */

/** What the gate screen shows. */
export type GateStep =
	/** The name field. */
	| { kind: 'ask' }
	/** "Someone already came in under this name. Is it you, on another device?" */
	| { kind: 'taken' }
	/** Two registrations share the name: pick by table. */
	| { kind: 'twice'; choices: ClassNameChoice[] }
	/** "We did not find a registration under this name": fix it, or join without. */
	| { kind: 'notFound' }
	/** "It's me" on a seat someone is in: waiting for the teacher to confirm (audit S1). */
	| { kind: 'awaitingTeacher' }
	/** The teacher did not confirm: join as someone else, or fix the name. */
	| { kind: 'claimDenied' }
	/** In the lesson: the gate is finished, the stage takes over. */
	| { kind: 'done' };

export interface GateState {
	name: string;
	step: GateStep;
	/** A call is in flight. */
	saving: boolean;
	/** The last call failed (network or server): the form stays, the line says so. */
	failed: boolean;
}

export function initialGateState(name = ''): GateState {
	return { name, step: { kind: 'ask' }, saving: false, failed: false };
}

/**
 * The step an answer leads to. 'seated' and 'joined' finish the gate; so does
 * 'nameTwiceLater' (the student is in, without a seat, and picks by table when
 * the tables arrive: `deferredPick` tells the caller to remember that).
 */
export function stepOfResponse(response: ClassArriveByNameResponse): GateStep {
	switch (response.outcome) {
		case 'nameTaken':
			return { kind: 'taken' };
		case 'nameTwice':
			return { kind: 'twice', choices: response.choices };
		case 'notFound':
			return { kind: 'notFound' };
		case 'awaitingTeacher':
			return { kind: 'awaitingTeacher' };
		case 'seated':
		case 'joined':
		case 'nameTwiceLater':
			return { kind: 'done' };
	}
}

/** The student is in, but two registrations share their name and no table is known yet. */
export function isDeferredPick(response: ClassArriveByNameResponse): boolean {
	return response.outcome === 'nameTwiceLater';
}

/** The full name to keep on this device after the answer, when the server gave one. */
export function arrivedName(response: ClassArriveByNameResponse): string | null {
	return response.outcome === 'seated' || response.outcome === 'joined' ? response.fullName : null;
}

/** The request of an answer: the first try carries no answer; each later button names its own. */
export function requestOf(
	mainId: string,
	fullName: string,
	answer?: ClassNameAnswer,
): { mainId: string; fullName: string; answer?: ClassNameAnswer } {
	return answer
		? { mainId, fullName: fullName.trim(), answer }
		: { mainId, fullName: fullName.trim() };
}

/** Back to the field with the name kept ("לתקן את השם"). */
export function backToAsk(state: GateState): GateState {
	return { ...state, step: { kind: 'ask' }, failed: false, saving: false };
}

/**
 * The label of one choice when two registrations share a name: its place in
 * the list (1-based). The server sends no table or topic (audit S3).
 */
export function choiceLabelParams(index: number): { key: string; n: number } {
	return { key: 'opening.name_twice.choice', n: index + 1 };
}

/**
 * The gate's next step when the student's own request changes (audit S1).
 * Only a request seen while waiting can finish the wait: an old answer found on
 * opening the gate is history. A pending request found on opening resumes the
 * wait (the student reloaded). `null`: the step stays.
 */
export function stepOfClaim(
	current: GateStep,
	status: 'pending' | 'approved' | 'denied' | null,
): GateStep | null {
	if (status === 'pending') return current.kind === 'ask' ? { kind: 'awaitingTeacher' } : null;
	if (current.kind !== 'awaitingTeacher') return null;
	if (status === 'approved') return { kind: 'done' };
	if (status === 'denied') return { kind: 'claimDenied' };

	// The request vanished (the student came in another way, on another tab): ask again.
	return { kind: 'ask' };
}
