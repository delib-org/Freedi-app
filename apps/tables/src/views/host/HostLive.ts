import m from 'mithril';
import { TABLES_BASE_URL, tablesSessionUrl } from '@freedi/table-assignment-client';
import { t, tPlural } from '@/lib/i18n';
import { Action } from '@/lib/action';
import { LiveValue } from '@/lib/live';
import { goTo } from '@/lib/navigate';
import { closeAndSplit, computeActionFor, trySplit } from '@/lib/tableAssignment/closeAndSplit';
import { tablesApi } from '@/lib/tableAssignment/client';
import { subscribeCounter } from '@/lib/tableAssignment/data';
import { showsChoicesByTopic } from '@/logic/choicesByTopic';
import { rememberCloseFlags } from '@/logic/closeFlags';
import { deriveDirectTables, seatCountsFromParticipants } from '@/logic/directTables';
import { arrivalStageOf, arrivedPeople, hostPrimaryOf } from '@/logic/arrival';
import { volunteerCount } from '@/logic/tableLeads';
import { isSplitSession } from '@/logic/topicPicker';
import { ChoicesByTopic } from '@/components/ChoicesByTopic';
import { CopyLink } from '@/components/CopyLink';
import type { HostContext } from '@/components/HostFrame';
import { QrCode } from '@/components/QrCode';
import { TableCards, tableViewsFromDirect } from '@/components/TableCards';
import { TopicCounts } from '@/components/TopicCounts';
import { FixDetailsDialog } from '@/views/host/FixDetailsDialog';
import { hostScreenPath } from '@/paths';

export interface LiveBodyAttrs {
	context: HostContext;
}

const QR_PX = 416;

/** Registration open: the count, the way in, and the one button that ends it. */
export const LiveBody: m.ClosureComponent<LiveBodyAttrs> = ({ attrs: first }) => {
	const sessionId = first.context.session.tableAssignmentId;
	const counter = new LiveValue('counter', subscribeCounter(sessionId));
	const compute = computeActionFor(sessionId);
	const close = new Action('tables.host.closeRegistration', 'tableAssignment.error.statusRefused');
	const openArrival = new Action('tables.host.openArrival', 'tableAssignment.error.statusRefused');
	const end = new Action('tables.host.endSession', 'tableAssignment.error.statusRefused');
	let fixing = false;

	function closeFreeMode(): void {
		void close.run(() => tablesApi.setStatus({ sessionId, status: 'registrationClosed' }), {
			sessionId,
		});
	}

	/** "Sit where you like": one press closes registration and publishes the tables. */
	async function closeAndPublish(): Promise<void> {
		const closed = await close.run(
			() => tablesApi.setStatus({ sessionId, status: 'registrationClosed' }),
			{ sessionId },
		);

		if (!closed) return;
		rememberCloseFlags(sessionId, closed.topicsWithOnePerson ?? []);
		goTo(hostScreenPath(sessionId, 'assignment'));
	}

	function endSession(): void {
		void end.run(() => tablesApi.setStatus({ sessionId, status: 'ended' }), { sessionId });
	}

	function arrivalLine(context: HostContext, registered: number): m.Children {
		if (arrivalStageOf(context.session) !== 'open') return null;
		const here = arrivedPeople(context.participants).length;

		return m(
			m.route.Link,
			{ href: hostScreenPath(sessionId, 'participants'), class: 'live__estimate live__here' },
			t('tableAssignment.arrival.hereCount', {
				here,
				notYet: Math.max(registered - here, 0),
			}),
		);
	}

	function countBlock(
		registered: number,
		tableSize: number,
		volunteers: number,
		arrival: m.Children,
	): m.Vnode {
		const tables = Math.ceil(registered / Math.max(tableSize, 1));

		return m('.live__count', [
			m(
				m.route.Link,
				{ href: hostScreenPath(sessionId, 'participants'), class: 'live__number-link' },
				[
					m('span.live__number', counter.state === 'loading' ? '–' : String(registered)),
					m('span.live__number-label', tPlural('tableAssignment.live.registered', registered)),
				],
			),
			arrival,
			registered > 0
				? m('span.live__estimate', tPlural('tableAssignment.live.estimate', tables))
				: null,
			volunteers > 0
				? m('span.live__estimate', tPlural('tableAssignment.tableLead.count', volunteers))
				: null,
			m(
				m.route.Link,
				{
					href: hostScreenPath(sessionId, 'participants'),
					class: 'btn btn--soft live__manage',
				},
				t('tableAssignment.participants.manage'),
			),
		]);
	}

	function joinCard(url: string): m.Vnode {
		return m('section.card.live__join', [
			m(QrCode, { url, widthPx: QR_PX, className: 'live__qr' }),
			m('span.live__url', { dir: 'ltr' }, url.replace(/^https?:\/\//, '')),
			m('.live__share', [
				m(CopyLink, { url }),
				m(
					'a.btn.btn--soft',
					{ href: hostScreenPath(sessionId, 'screen'), target: '_blank', rel: 'noopener' },
					t('tableAssignment.roomScreen.show'),
				),
			]),
		]);
	}

	function actionBlock(context: HostContext): m.Children {
		const { session } = context;
		const isOpen = session.status === 'registrationOpen';

		if (!isOpen) {
			return [
				m(
					'button.btn.btn--primary.btn--cta',
					{ type: 'button', disabled: end.busy, onclick: endSession },
					t(end.busy ? 'tableAssignment.saving' : 'tableAssignment.control.ended'),
				),
				end.errorKey ? m('p.notice.notice--error', { role: 'alert' }, t(end.errorKey)) : null,
			];
		}

		const isMix = session.mode === 'ranked';
		const isSplit = isSplitSession(session);
		const primary = hostPrimaryOf(session);

		if (primary === 'openArrival') {
			return [
				m(
					'button.btn.btn--primary.btn--cta',
					{
						type: 'button',
						disabled: openArrival.busy,
						onclick: () =>
							void openArrival.run(() => tablesApi.openArrival({ sessionId }), { sessionId }),
					},
					t(openArrival.busy ? 'tableAssignment.saving' : 'tableAssignment.arrival.open'),
				),
				m('p.live__note', t('tableAssignment.arrival.openNote')),
				openArrival.errorKey
					? m('p.notice.notice--error', { role: 'alert' }, t(openArrival.errorKey))
					: null,
				isMix ? trialButton() : null,
			];
		}
		const arrived = arrivedPeople(context.participants).length;
		const nobodyHere = primary === 'arrange' && arrived === 0;
		const onClose = (): void => {
			if (isMix) void closeAndSplit(sessionId, close);
			else if (isSplit) void closeAndPublish();
			else closeFreeMode();
		};
		const label =
			primary === 'arrange'
				? 'tableAssignment.arrival.arrange'
				: isMix
					? 'tableAssignment.live.close'
					: isSplit
						? 'tableAssignment.live.close.direct'
						: 'tableAssignment.control.registrationClosed';

		return [
			m(
				'button.btn.btn--primary.btn--cta',
				{
					type: 'button',
					disabled: close.busy || compute.busy || nobodyHere,
					onclick: onClose,
				},
				t(close.busy || compute.busy ? 'tableAssignment.saving' : label),
			),
			close.errorKey ? m('p.notice.notice--error', { role: 'alert' }, t(close.errorKey)) : null,
			nobodyHere ? m('p.live__note', t('tableAssignment.arrange.nobody')) : null,
			isMix ? m('p.live__note', t('tableAssignment.live.closeNote')) : null,
			isMix ? trialButton() : null,
		];
	}

	/** Ranked mode, registration open: see how the tables would look now, without closing. */
	function trialButton(): m.Children {
		return [
			m(
				'button.btn.btn--outline',
				{
					type: 'button',
					disabled: close.busy || compute.busy,
					onclick: () => void trySplit(sessionId),
				},
				t(compute.busy ? 'tableAssignment.preview.computing' : 'tableAssignment.live.trial'),
			),
			m('p.live__note', t('tableAssignment.live.trialNote')),
			compute.errorKey ? m('p.notice.notice--error', { role: 'alert' }, t(compute.errorKey)) : null,
		];
	}

	function freeTables(context: HostContext): m.Children {
		const { session, topics, participants } = context;
		const tableSize = session.settings.tableSize ?? 0;

		if (isSplitSession(session)) {
			return m(TopicCounts, { topics, seatsPerTable: tableSize });
		}

		const tables = deriveDirectTables(topics, seatCountsFromParticipants(participants), tableSize);

		return m(TableCards, {
			tables: tableViewsFromDirect(tables, participants),
			capacity: tableSize,
		});
	}

	return {
		oninit() {
			counter.start();
			compute.clear();
		},
		onremove() {
			counter.stop();
		},
		view({ attrs }) {
			const { context } = attrs;
			const { session, topics } = context;
			const isOpen = session.status === 'registrationOpen';
			const url = tablesSessionUrl(TABLES_BASE_URL, sessionId);
			const registered = counter.data ?? 0;

			return m('.live', [
				m('h1.visually-hidden', { dir: 'auto' }, session.title),
				m('.live__head', [
					m(
						'span.pill.pill--status',
						{ class: isOpen ? 'pill--success' : 'pill--warning' },
						t(isOpen ? 'tableAssignment.live.status' : 'tableAssignment.status.registrationClosed'),
					),
					m(
						'button.btn.btn--text',
						{
							type: 'button',
							onclick: () => {
								fixing = true;
							},
						},
						t('tableAssignment.fixDetails'),
					),
				]),
				countBlock(
					registered,
					session.settings.tableSize ?? 1,
					volunteerCount(context.participants),
					arrivalLine(context, registered),
				),
				isOpen ? joinCard(url) : null,
				isOpen && showsChoicesByTopic(session, topics)
					? m(ChoicesByTopic, { sessionId, topics, registered })
					: null,
				actionBlock(context),
				session.mode === 'direct' ? freeTables(context) : null,
				fixing
					? m(FixDetailsDialog, {
							session,
							topics,
							onClose: () => {
								fixing = false;
							},
						})
					: null,
			]);
		},
	};
};
