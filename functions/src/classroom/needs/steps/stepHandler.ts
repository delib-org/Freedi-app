import type { Firestore } from 'firebase-admin/firestore';
import type { ClassNeedsGame, NeedsRefusal, PlanPosition } from '@freedi/shared-types';
import type { GameChange } from '../engine/gameRef';

/** What a step may read when the engine asks it something. */
export interface StepContext {
	firestore: Firestore;
	mainId: string;
	game: ClassNeedsGame;
	now: number;
}

/** The step tried what it could: no second run, the teacher decides. */
export const GAVE_UP = 'gave-up';
export type WorkOutcome = void | typeof GAVE_UP;

/**
 * What entering and leaving one TYPE of step means on the server (architecture 1.2).
 * A handler never names a kind of game. Work and close may run twice for one entry
 * (a retry, the sweep), so both must be idempotent.
 */
export interface StepHandler {
	/** Why the teacher cannot move the class into this step now, or null. */
	refusal?(ctx: StepContext): Promise<NeedsRefusal | null>;
	/** The part a class that comes from another step lands on, when it is not the first one. */
	landsOn?(game: ClassNeedsGame): string | null;
	/** What else the game doc becomes when a part opens. Written with the move itself. */
	opens?(game: ClassNeedsGame, partKey: string, to: PlanPosition): GameChange;
	/** Timed parts that also have server work. Parts that last until the work ends need no mention. */
	worksDuring?: readonly string[];
	work?(ctx: StepContext, partKey: string): Promise<WorkOutcome>;
	/** Runs once the class left the step forward, before any work of the step it entered. */
	close?(ctx: StepContext): Promise<void>;
}
