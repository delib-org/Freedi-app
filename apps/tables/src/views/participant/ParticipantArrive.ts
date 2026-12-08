import m from 'mithril';
import { t } from '@/lib/i18n';
import { Action } from '@/lib/action';
import { tablesApi } from '@/lib/tableAssignment/client';
import { canEditPreferences } from '@/logic/nextAction';
import { checkIcon } from '@/components/icons';
import { EventNote } from '@/components/EventNote';
import { ExplanationLink } from '@/components/ExplanationLink';
import type { ParticipantContext } from '@/components/ParticipantFrame';
import { detailsCard } from '@/views/participant/ParticipantWaiting';

const FIRST_NAME_SEPARATOR = /\s+/;
const DONE_ICON_SIZE = 32;

/**
 * "I'm here" (אני כאן): a registered person at the event who has not said so yet.
 * One tap when nothing changes; "edit details" first when they changed their mind
 * (saving counts as arriving). After the host arranged, the line says the tables
 * are out and a tap finds a place.
 */
export const ParticipantArrive: m.ClosureComponent<{ context: ParticipantContext }> = () => {
	const arrive = new Action(
		'tables.participant.arrive',
		'tableAssignment.error.registrationClosed',
	);

	return {
		view({ attrs }) {
			const { context } = attrs;
			const { me, session } = context;

			if (!me) return null;
			const name = me.fullName.trim().split(FIRST_NAME_SEPARATOR)[0];
			const sessionId = session.tableAssignmentId;
			const arranged = session.status !== 'registrationOpen';
			const editTo = arranged
				? session.status === 'published' && canEditPreferences(session.status, false)
					? 'preferences'
					: null
				: 'name';

			return m('.screen', [
				m('.waiting__head', [
					m('span.waiting__done-mark', { 'aria-hidden': 'true' }, checkIcon(DONE_ICON_SIZE)),
					m(
						'h1.screen__title.screen__title--page',
						{ dir: 'auto' },
						t('tableAssignment.arrival.title', { name }),
					),
					m(
						'p.waiting__lead',
						t(arranged ? 'tableAssignment.arrival.lateLead' : 'tableAssignment.arrival.lead'),
					),
				]),
				m(
					'button.btn.btn--primary.btn--cta',
					{
						type: 'button',
						disabled: arrive.busy,
						onclick: () => void arrive.run(() => tablesApi.arrive({ sessionId }), { sessionId }),
					},
					t(arrive.busy ? 'tableAssignment.saving' : 'tableAssignment.arrival.imHere'),
				),
				arrive.errorKey ? m('p.notice.notice--error', { role: 'alert' }, t(arrive.errorKey)) : null,
				m(EventNote, { session }),
				m(ExplanationLink, { session }),
				detailsCard(context, me, editTo),
			]);
		},
	};
};
