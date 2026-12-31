import m from 'mithril';
import { percentOf } from '../lib/activity';

export interface ShareCellAttrs {
	count: number;
	total: number;
	/** "At least " when the report is partial. */
	atLeast: string;
}

/** How many contributions, and what part of them all: a number first, the bar only repeats it. */
export const ShareCell: m.Component<ShareCellAttrs> = {
	view({ attrs: { count, total, atLeast } }) {
		const width = total > 0 ? `${(count / total) * 100}%` : '0%';

		return m('td[data-label=Contributions]', [
			m('span.share', [
				m('span.share__count', atLeast + count.toLocaleString()),
				m('span.share__percent', percentOf(count, total)),
			]),
			m('span.share__track[aria-hidden=true]', m('span.share__bar', { style: { width } })),
		]);
	},
};
