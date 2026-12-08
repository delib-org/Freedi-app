import m from 'mithril';
import type { TableAssignmentRosterEntry } from '@freedi/shared-types';
import { t, tPlural } from '@/lib/i18n';
import { LiveValue } from '@/lib/live';
import { subscribeRuns } from '@/lib/tableAssignment/data';
import { Action } from '@/lib/action';
import { tablesApi } from '@/lib/tableAssignment/client';
import { applyRosterFilter, arrivedPeople, hasArrived, usesArrival } from '@/logic/arrival';
import type { RosterFilter } from '@/logic/arrival';
import { volunteerCount } from '@/logic/tableLeads';
import { publishedRunOf, unseatedSincePublished } from '@/logic/latecomers';
import {
	allSelected,
	namesForSharing,
	rosterMatching,
	selectedPeople,
	summarizeParticipants,
	toggleAllShown,
	toggleSelected,
} from '@/logic/participants';
import { HostFrame } from '@/components/HostFrame';
import type { HostContext } from '@/components/HostFrame';
import { StateBox } from '@/components/StateBox';
import { CopyText } from '@/components/CopyLink';
import { BatchRemoveDialog } from '@/views/host/BatchRemoveDialog';
import { RemoveParticipantDialog } from '@/views/host/RemoveParticipantDialog';

interface ParticipantsBodyAttrs {
	context: HostContext;
}

const ParticipantsBody: m.ClosureComponent<ParticipantsBodyAttrs> = (initial) => {
	const runs = new LiveValue(
		'runs',
		subscribeRuns(initial.attrs.context.session.tableAssignmentId),
	);
	let search = '';
	let rosterFilter: RosterFilter = 'all';
	const markArrival = new Action('tables.host.markArrival', 'tableAssignment.error.statusRefused');
	const markLead = new Action('tables.host.markLead', 'tableAssignment.error.statusRefused');
	let removing: TableAssignmentRosterEntry | null = null;
	let selected: ReadonlySet<string> = new Set();
	/** Who the open batch dialog is about, fixed when it opened: the list shrinks as they are removed. */
	let removingMany: readonly TableAssignmentRosterEntry[] | null = null;

	/** Add or remove the "can lead a table" mark of one person. */
	function leadToggle(person: TableAssignmentRosterEntry): m.Vnode {
		const sessionId = person.sessionId;
		const next = person.canLeadTable !== true;

		return m(
			'button.btn.btn--text',
			{
				type: 'button',
				disabled: markLead.busy,
				'aria-label': t(
					next
						? 'tableAssignment.tableLead.markAdd.aria'
						: 'tableAssignment.tableLead.markRemove.aria',
					{
						name: person.fullName,
					},
				),
				onclick: () =>
					void markLead.run(
						() => tablesApi.markLead({ sessionId, uid: person.uid, canLead: next }),
						{ sessionId, uid: person.uid },
					),
			},
			t(next ? 'tableAssignment.tableLead.markAdd' : 'tableAssignment.tableLead.markRemove'),
		);
	}

	/** Mark one person as here, or take the mark back (host, by hand). */
	function arrivalToggle(person: TableAssignmentRosterEntry, seated: boolean): m.Vnode | null {
		const here = hasArrived(person);

		if (here && seated) return null;

		return m(
			'button.btn.btn--text',
			{
				type: 'button',
				disabled: markArrival.busy,
				'aria-label': t(
					here ? 'tableAssignment.arrival.unmark.aria' : 'tableAssignment.arrival.mark.aria',
					{ name: person.fullName },
				),
				onclick: () =>
					void markArrival.run(
						() =>
							tablesApi.markArrival({
								sessionId: person.sessionId,
								uid: person.uid,
								arrived: !here,
							}),
						{ sessionId: person.sessionId, uid: person.uid },
					),
			},
			t(here ? 'tableAssignment.arrival.unmark' : 'tableAssignment.arrival.mark'),
		);
	}

	/** Everyone, who is here, who is not here yet, or who volunteered to lead a table. */
	function filterChips(filters: readonly RosterFilter[]): m.Vnode {
		const chip = (filter: RosterFilter): m.Vnode =>
			m(
				'button.roster__filter',
				{
					type: 'button',
					'aria-pressed': String(rosterFilter === filter),
					onclick: () => {
						rosterFilter = filter;
					},
				},
				t(`tableAssignment.participants.filter.${filter}`),
			);

		return m(
			'.roster__filters',
			{ role: 'group', 'aria-label': t('tableAssignment.participants.filter') },
			filters.map(chip),
		);
	}

	function row(
		person: TableAssignmentRosterEntry,
		canRemove: boolean,
		unseated: ReadonlySet<string>,
		arrival: { shown: boolean; arranged: boolean; seated: ReadonlySet<string> },
	): m.Vnode {
		return m('li.roster__item', { key: person.uid }, [
			canRemove
				? m('label.roster__check', [
						m('input', {
							type: 'checkbox',
							'aria-label': t('tableAssignment.removeMany.rowCheck', { name: person.fullName }),
							checked: selected.has(person.uid),
							onchange: () => {
								selected = toggleSelected(selected, person.uid);
							},
						}),
					])
				: null,
			m('span.roster__name', { dir: 'auto' }, person.fullName),
			unseated.has(person.uid)
				? m('span.pill.pill--warning.roster__tag', t('tableAssignment.participants.unseated'))
				: null,
			person.claimedByName
				? m('span.pill.pill--neutral.roster__tag', t('tableAssignment.participants.claimedByName'))
				: null,
			arrival.shown && hasArrived(person)
				? m('span.pill.pill--success.roster__tag', t('tableAssignment.arrival.here'))
				: null,
			arrival.shown && !hasArrived(person)
				? m(
						'span.pill.pill--neutral.roster__tag',
						t(
							arrival.arranged
								? 'tableAssignment.arrival.didNotCome'
								: 'tableAssignment.arrival.notHere',
						),
					)
				: null,
			person.canLeadTable
				? m('span.pill.pill--success.roster__tag', t('tableAssignment.tableLead.volunteered'))
				: null,
			canRemove && arrival.shown ? arrivalToggle(person, arrival.seated.has(person.uid)) : null,
			canRemove ? leadToggle(person) : null,
			canRemove
				? m(
						'button.btn.btn--text',
						{
							type: 'button',
							'aria-label': t('tableAssignment.remove.ariaLabel', { name: person.fullName }),
							onclick: () => {
								removing = person;
							},
						},
						t('tableAssignment.remove'),
					)
				: null,
		]);
	}

	/** The "select all shown" box, the count of ticked people and the one remove button. */
	function bulkBar(
		shown: readonly TableAssignmentRosterEntry[],
		picked: readonly TableAssignmentRosterEntry[],
	): m.Vnode {
		return m('.roster__bulk', [
			m('label.roster__select-all', [
				m('input', {
					type: 'checkbox',
					disabled: shown.length === 0,
					checked: allSelected(shown, selected),
					onchange: () => {
						selected = toggleAllShown(shown, selected);
					},
				}),
				m('span', t('tableAssignment.removeMany.selectAll')),
			]),
			picked.length > 0
				? [
						m(
							'span.roster__selected',
							{ role: 'status' },
							tPlural('tableAssignment.removeMany.selected', picked.length),
						),
						m(
							'button.btn.btn--outline',
							{
								type: 'button',
								onclick: () => {
									removingMany = picked;
								},
							},
							tPlural('tableAssignment.removeMany.button', picked.length),
						),
					]
				: null,
		]);
	}

	return {
		oninit() {
			runs.start();
		},
		onremove() {
			runs.stop();
		},
		view({ attrs }) {
			const { session, participants } = attrs.context;
			const summary = summarizeParticipants(participants);
			// People who registered after publishing and have no seat yet (the host seats them by computing again).
			const unseated = unseatedSincePublished(
				session.status === 'published'
					? publishedRunOf(runs.data ?? [], session.publishedRunId)
					: undefined,
				participants,
			);
			const unseatedUids = new Set(unseated.map((person) => person.uid));
			const canRemove = session.status !== 'ended';
			const volunteers = volunteerCount(participants);
			const withArrival = usesArrival(session);
			const arranged = session.status !== 'registrationOpen';
			const here = arrivedPeople(participants).length;
			const shown = applyRosterFilter(rosterMatching(participants, search), rosterFilter);
			const seatedUids = new Set(
				participants
					.filter((person) => hasArrived(person) && arranged && !unseatedUids.has(person.uid))
					.map((person) => person.uid),
			);
			const picked = selectedPeople(participants, selected);

			if (participants.length === 0) {
				return m(StateBox, { kind: 'empty', messageKey: 'tableAssignment.participants.empty' });
			}

			return [
				m('section.card', [
					m(
						'dl.counts',
						(
							[
								['registered', summary.registered],
								...(withArrival
									? ([
											['here', here],
											[arranged ? 'didNotCome' : 'notHere', participants.length - here],
										] as const)
									: []),
								['withPreferences', summary.withPreferences],
								...(volunteers > 0 ? ([['volunteered', volunteers]] as const) : []),
								...(unseated.length > 0 ? ([['unseated', unseated.length]] as const) : []),
							] as const
						).map(([key, value]) =>
							m('div.counts__item', { key }, [
								m('dt', t(`tableAssignment.count.${key}`)),
								m('dd', String(value)),
							]),
						),
					),
					m('p.card__hint', t('tableAssignment.participants.privacy')),
				]),
				m('section.card', [
					m('label.field', [
						m('span.field__label', t('tableAssignment.participants.search')),
						m('input.field__input', {
							type: 'search',
							value: search,
							oninput: (event: Event) => {
								search = (event.target as HTMLInputElement).value;
							},
						}),
					]),
					m(
						'.roster__share',
						m(CopyText, {
							text: namesForSharing(shown),
							labelKey: search.trim()
								? 'tableAssignment.participants.copyShownNames'
								: 'tableAssignment.participants.copyNames',
							copiedKey: 'tableAssignment.participants.namesCopied',
							failedKey: 'tableAssignment.participants.copyNamesFailed',
							operation: 'tables.hostParticipants.copyNames',
						}),
					),
					withArrival || volunteers > 0
						? filterChips([
								'all',
								...(withArrival ? (['here', 'notYet'] as const) : []),
								...(volunteers > 0 ? (['volunteered'] as const) : []),
							])
						: null,
					markLead.errorKey
						? m('p.notice.notice--error', { role: 'alert' }, t(markLead.errorKey))
						: null,
					markArrival.errorKey
						? m('p.notice.notice--error', { role: 'alert' }, t(markArrival.errorKey))
						: null,
					canRemove ? bulkBar(shown, picked) : null,
					m(
						'ul.roster',
						shown.map((person) =>
							row(person, canRemove, unseatedUids, {
								shown: withArrival,
								arranged,
								seated: seatedUids,
							}),
						),
					),
				]),
				removingMany
					? m(BatchRemoveDialog, {
							sessionId: session.tableAssignmentId,
							people: removingMany,
							onRemoved: (uids: readonly string[]) => {
								const gone = new Set(uids);
								selected = new Set([...selected].filter((uid) => !gone.has(uid)));
							},
							onClose: () => {
								removingMany = null;
							},
						})
					: null,
				removing
					? m(RemoveParticipantDialog, {
							person: removing,
							onClose: () => {
								removing = null;
							},
						})
					: null,
			];
		},
	};
};

/** `/host/sessions/:id/participants`: names, search, and taking someone off the list. */
export const HostParticipants: m.Component<{ id: string }> = {
	view({ attrs }) {
		return m(HostFrame, {
			sessionId: attrs.id,
			titleKey: 'tableAssignment.screen.participants',
			participants: true,
			deletable: true,
			render: (context: HostContext) => m(ParticipantsBody, { context }),
		});
	},
};
