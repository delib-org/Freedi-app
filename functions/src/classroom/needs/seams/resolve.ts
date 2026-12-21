import { SEAM_MIX_KEY, SEAM_NEEDS_SOURCE } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { sideMixKey } from './mixKey/sideMixKey';
import { studentsWrite } from './needsSource/studentsWrite';
import type { MixKeySeam, NeedsSourceSeam } from './types';

/** The implementation a game's plan names. An unknown name is a plan this server cannot play. */

const MIX_KEYS: Record<string, MixKeySeam> = { [SEAM_MIX_KEY.side]: sideMixKey };
const NEEDS_SOURCES: Record<string, NeedsSourceSeam> = {
	[SEAM_NEEDS_SOURCE.studentsWrite]: studentsWrite,
};

export function mixKeyOf({ plan }: Pick<ClassNeedsGame, 'plan'>): MixKeySeam {
	const seam = MIX_KEYS[plan.seams.mixKey];
	if (!seam) throw new RangeError(`Unknown mix key: ${plan.seams.mixKey}`);

	return seam;
}

export function needsSourceOf({ plan }: Pick<ClassNeedsGame, 'plan'>): NeedsSourceSeam {
	const seam = NEEDS_SOURCES[plan.seams.needsSource];
	if (!seam) throw new RangeError(`Unknown needs source: ${plan.seams.needsSource}`);

	return seam;
}
