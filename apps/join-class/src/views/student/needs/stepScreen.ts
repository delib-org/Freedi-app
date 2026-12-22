import type { ClassNeedsGame, Statement } from '@freedi/shared-types';

/** What every step screen of a needs game gets (views/student/needs/steps/*). */
export interface NeedsStepAttrs {
	main: Statement;
	game: ClassNeedsGame;
}
