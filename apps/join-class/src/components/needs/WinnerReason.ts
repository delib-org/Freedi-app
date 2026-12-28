import m from 'mithril';
import type { ClassNeed } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { NeedsAnswered } from './NeedsAnswered';

/**
 * Why a proposal won: the class's comparison chose it, not the number of needs it answers
 * (scoreGame in shared-types). Both are said, then the needs it answers and those it does not.
 */

export interface WinnerReasonAttrs {
	needs: readonly ClassNeed[];
	/** Ids of the needs it answers; absent when it was not checked, or in an older game. */
	answered?: readonly string[];
	/** Read by the winners themselves. */
	mine: boolean;
}

export const WinnerReason: m.Component<WinnerReasonAttrs> = {
	view({ attrs: { needs, answered, mine } }) {
		return m('.needs-reason', { 'data-testid': 'winner-reason' }, [
			m('p.needs-reason__why', t(mine ? 'needs.results.why_yours' : 'needs.results.why_theirs')),
			answered
				? [
						m(
							'p.needs-reason__count',
							t(mine ? 'needs.results.yours_answers' : 'needs.ours.answers', {
								n: answered.length,
								total: needs.length,
							}),
						),
						m(NeedsAnswered, { needs, answered }),
					]
				: null,
		]);
	},
};
