import {
	SEAM_MIX_KEY,
	SEAM_NEEDS_SOURCE,
	SEAM_PROPOSAL_CHECK,
	SEAM_PROPOSAL_FORM,
} from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { sideMixKey } from './mixKey/sideMixKey';
import { studentsWrite } from './needsSource/studentsWrite';
import { aiCoverage } from './proposalCheck/aiCoverage';
import { textForm } from './proposalForm/textForm';
import type { MixKeySeam, NeedsSourceSeam, ProposalCheckSeam, ProposalFormSeam } from './types';

/** The implementation a game's plan names. An unknown name is a plan this server cannot play. */

const MIX_KEYS: Record<string, MixKeySeam> = { [SEAM_MIX_KEY.side]: sideMixKey };
const NEEDS_SOURCES: Record<string, NeedsSourceSeam> = {
	[SEAM_NEEDS_SOURCE.studentsWrite]: studentsWrite,
};
const PROPOSAL_FORMS: Record<string, ProposalFormSeam> = { [SEAM_PROPOSAL_FORM.text]: textForm };
const PROPOSAL_CHECKS: Record<string, ProposalCheckSeam> = {
	[SEAM_PROPOSAL_CHECK.aiCoverage]: aiCoverage,
};

type Game = Pick<ClassNeedsGame, 'plan'>;

function named<S>(seams: Record<string, S>, name: string, what: string): S {
	const seam = seams[name];
	if (!seam) throw new RangeError(`Unknown ${what}: ${name}`);

	return seam;
}

export const mixKeyOf = ({ plan }: Game): MixKeySeam =>
	named(MIX_KEYS, plan.seams.mixKey, 'mix key');

export const needsSourceOf = ({ plan }: Game): NeedsSourceSeam =>
	named(NEEDS_SOURCES, plan.seams.needsSource, 'needs source');

export const proposalFormOf = ({ plan }: Game): ProposalFormSeam =>
	named(PROPOSAL_FORMS, plan.seams.proposalForm, 'proposal form');

export const proposalCheckOf = ({ plan }: Game): ProposalCheckSeam =>
	named(PROPOSAL_CHECKS, plan.seams.proposalCheck, 'proposal check');
