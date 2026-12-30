import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { hasFailedWork, partAt } from '@/lib/needs/gameState';
import { isRatingOpen } from '@/lib/needs/ratingView';
import { teacherChecks } from '@/lib/needs/teacherCheck';
import { NeedsFrame } from '../NeedsFrame';
import { RATE_IMPROVE_RATE, partMarker } from '../partMarker';
import type { NeedsStepAttrs } from '../stepScreen';
import { CheckWait } from './CheckWait';
import { RateList } from './RateList';
import { WriteProposal } from './WriteProposal';

/**
 * Step 8 (S8, S8i): the class rates the proposals with faces, every group improves its own with
 * what the class misses in it, and the class rates again.
 */

/** Nothing to do on this phone now: the proposals are handed out, or there are too few. */
function waiting({ game }: NeedsStepAttrs, key: string): m.Children {
	return m(NeedsFrame, { game }, [
		partMarker(partAt(game)?.key, RATE_IMPROVE_RATE),
		m(
			'.needs-card',
			{ role: 'status', 'data-testid': 'rate-wait' },
			m('p.needs-card__title', t(key)),
		),
	]);
}

export const Rate: m.Component<NeedsStepAttrs> = {
	view({ attrs }) {
		const { game } = attrs;
		const { table } = classState;
		if (hasFailedWork(game)) return waiting(attrs, 'needs.rate.too_few');
		const part = partAt(game)?.key;
		if (part === NEEDS_PART.gather || part === NEEDS_PART.teacherRead) {
			if (!table || !teacherChecks(game)) return waiting(attrs, 'needs.check.wait');

			return [m(CheckWait, { ...attrs, key: table.tableId, table })];
		}
		if (isRatingOpen(game)) return m(RateList, attrs);
		if (part !== NEEDS_PART.improve) return waiting(attrs, 'needs.compare.dealing');
		// A student with no group has no text to improve.
		if (!table) return waiting(attrs, 'needs.part.improve');

		// A student who was moved improves with the other group.
		return [m(WriteProposal, { ...attrs, key: table.tableId, table, improves: true })];
	},
};
