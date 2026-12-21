import type { ClassGameKind, Statement } from '@freedi/shared-types';

/** In the student entry bundle: keep it to this one question (a type import costs nothing). */
const NEEDS: ClassGameKind = 'needs';

/** The lesson is a needs game: its step, clock and groups live on `classNeedsGames/{mainId}`. */
export function isNeedsGame(main: Statement | null | undefined): boolean {
	return main?.statementSettings?.classGameKind === NEEDS;
}
