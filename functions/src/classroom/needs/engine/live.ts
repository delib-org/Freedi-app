import { NEEDS_GAME_STATUS } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';

/** The game goes on: neither paused nor ended. */
export const isLive = (game: Pick<ClassNeedsGame, 'status'>): boolean =>
	game.status === NEEDS_GAME_STATUS.live;
