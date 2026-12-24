import { createHash } from 'crypto';
import {
	NEEDS_PROPOSAL_MAX_CHARS,
	checkProposalText,
	comparableBody,
	textBody,
	textToModerate,
} from '@freedi/shared-types';
import type { ProposalFormSeam } from '../types';

/** Kind A: a group writes one short text, within the plan's word limit. */

const textOf = (raw: unknown): unknown => {
	const { form, text } = (raw ?? {}) as { form?: unknown; text?: unknown };

	return form === 'text' ? text : undefined;
};

export const textForm: ProposalFormSeam = {
	maxChars: NEEDS_PROPOSAL_MAX_CHARS,

	parse(raw, rules) {
		const checked = checkProposalText(textOf(raw), rules.proposalMaxWords);
		if (checked.ok) return { ok: true, body: textBody(checked.text) };

		return { ok: false, problem: checked.problem === 'empty' ? 'empty' : 'too-long' };
	},

	hashOf: (body) => createHash('sha256').update(comparableBody(body), 'utf8').digest('hex'),

	textToModerate,
};
