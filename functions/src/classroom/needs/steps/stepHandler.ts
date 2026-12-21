import type { Firestore } from 'firebase-admin/firestore';
import type { ClassNeedsGame, NeedsRefusal } from '@freedi/shared-types';

/** What a step may read when the engine asks it something. */
export interface StepContext {
	firestore: Firestore;
	mainId: string;
	game: ClassNeedsGame;
	now: number;
}

/**
 * What entering and leaving one TYPE of step means on the server (architecture 1.2).
 * A handler never names a kind of game. Work and close may run twice for one entry
 * (a retry, the sweep), so both must be idempotent.
 */
export interface StepHandler {
	/** Why the teacher cannot move the class into this step now, or null. */
	refusal?(ctx: StepContext): Promise<NeedsRefusal | null>;
	/** Timed parts that also have server work. Parts that last until the work ends need no mention. */
	worksDuring?: readonly string[];
	work?(ctx: StepContext, partKey: string): Promise<void>;
	/** Runs once the class left the step forward, before any work of the step it entered. */
	close?(ctx: StepContext): Promise<void>;
}
