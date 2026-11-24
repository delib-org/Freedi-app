import m from 'mithril';
import type { TableAssignmentTopic, TablesChoicesResponse } from '@freedi/shared-types';
import { logError } from '@freedi/shared-utils';
import { t, tPlural } from '@/lib/i18n';
import { tablesApi } from '@/lib/tableAssignment/client';
import { demandRows, hasAnyChoices, nextRefreshDelay } from '@/logic/choicesByTopic';
import type { DemandRow } from '@/logic/choicesByTopic';

export interface ChoicesByTopicAttrs {
	sessionId: string;
	topics: readonly TableAssignmentTopic[];
	/** The live registered count: when it moves, the counts are asked for again (debounced). */
	registered: number;
	/** Leave out the heading when the panel sits under a heading of its own. */
	headingless?: boolean;
}

const OPERATION = 'tables.host.choicesByTopic';
const KEY = 'tableAssignment.demand';
const RANK_KEYS = ['rank1', 'rank2', 'rank3'] as const;
const PLACEHOLDER_ROWS = 3;

function countsTable(rows: readonly DemandRow[]): m.Vnode {
	return m('.demand__scroll', [
		m('table.demand__table', [
			m('thead', [
				m('tr', [
					m('th', { scope: 'col' }, t('tableAssignment.demand.topic')),
					RANK_KEYS.map((rank) => m('th.demand__number', { scope: 'col' }, t(`${KEY}.${rank}`))),
					m('th.demand__number', { scope: 'col' }, t(`${KEY}.total`)),
				]),
			]),
			m(
				'tbody',
				rows.map((row) =>
					m('tr', { key: row.topicId }, [
						m('th.demand__topic', { scope: 'row', dir: 'auto' }, row.title),
						row.ranked.map((count, place) => m('td.demand__number', { key: place }, String(count))),
						m('td.demand__number.demand__total', String(row.total)),
					]),
				),
			),
		]),
	]);
}

/**
 * "Choices by topic" (הבחירות לפי נושא): per topic, how many ranked it 1st, 2nd and 3rd and how
 * many ranked it at all, plus how many ranked nothing. Counts only: the host never learns which
 * guest chose what. Refreshes, debounced, when the registered counter moves; "Update" asks now.
 */
export const ChoicesByTopic: m.ClosureComponent<ChoicesByTopicAttrs> = () => {
	let data: TablesChoicesResponse | null = null;
	let failed = false;
	let loading = false;
	let seenRegistered: number | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let removed = false;
	let latest = 0;

	async function load(sessionId: string): Promise<void> {
		const ticket = ++latest;

		loading = true;
		failed = false;
		m.redraw();
		try {
			const response = await tablesApi.choices({ sessionId });

			if (ticket === latest) data = response;
		} catch (error) {
			logError(error, { operation: OPERATION, metadata: { sessionId } });
			if (ticket === latest) failed = true;
		} finally {
			if (ticket === latest) loading = false;
			if (!removed) m.redraw();
		}
	}

	function follow(attrs: ChoicesByTopicAttrs): void {
		const delay = nextRefreshDelay(seenRegistered, attrs.registered);

		seenRegistered = attrs.registered;
		if (delay === null) return;
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => {
			timer = null;
			if (!removed) void load(attrs.sessionId);
		}, delay);
	}

	function body(attrs: ChoicesByTopicAttrs): m.Children {
		if (failed) {
			return m('.demand__state', { role: 'alert' }, [
				m('p', t(`${KEY}.error`)),
				m(
					'button.btn.btn--outline',
					{ type: 'button', onclick: () => void load(attrs.sessionId) },
					t('tableAssignment.retry'),
				),
			]);
		}
		if (data === null) {
			return m(
				'.demand__placeholders',
				{ role: 'status', 'aria-label': t(`${KEY}.loading`) },
				Array.from({ length: PLACEHOLDER_ROWS }, (_unused, index) =>
					m('span.demand__placeholder', { key: index, 'aria-hidden': 'true' }),
				),
			);
		}
		if (data.belowThreshold) {
			return m('p.demand__empty', t(`${KEY}.belowThreshold`, { n: data.minRegistrants }));
		}
		if (!hasAnyChoices(data)) return m('p.demand__empty', t(`${KEY}.none`));

		return [
			countsTable(demandRows(attrs.topics, data)),
			m('p.demand__rest', tPlural(`${KEY}.noPreference`, data.noPreference)),
		];
	}

	return {
		oninit({ attrs }) {
			follow(attrs);
		},
		onupdate({ attrs }) {
			follow(attrs);
		},
		onremove() {
			removed = true;
			if (timer) clearTimeout(timer);
		},
		view({ attrs }) {
			// With nobody registered the screen shows the way in; there is nothing to count yet.
			if (attrs.registered <= 0) return null;

			return m('section.demand', { 'aria-busy': String(loading) }, [
				m('.demand__head', [
					attrs.headingless ? null : m('h2.demand__heading', t(KEY)),
					m(
						'button.btn.btn--text',
						{ type: 'button', disabled: loading, onclick: () => void load(attrs.sessionId) },
						t(`${KEY}.refresh`),
					),
				]),
				body(attrs),
			]);
		},
	};
};
