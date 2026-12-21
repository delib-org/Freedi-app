import { SEAM_MIX_KEY } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { sideMixKey } from './mixKey/sideMixKey';
import type { MixKeySeam } from './types';

/** The implementation a game's plan names. An unknown name is a plan this server cannot play. */

const MIX_KEYS: Record<string, MixKeySeam> = { [SEAM_MIX_KEY.side]: sideMixKey };

export function mixKeyOf({ plan }: Pick<ClassNeedsGame, 'plan'>): MixKeySeam {
	const seam = MIX_KEYS[plan.seams.mixKey];
	if (!seam) throw new RangeError(`Unknown mix key: ${plan.seams.mixKey}`);

	return seam;
}
