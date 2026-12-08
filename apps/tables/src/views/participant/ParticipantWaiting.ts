import m from 'mithril';
import type {
	TableAssignment,
	TableAssignmentParticipant,
	TableAssignmentTopic,
} from '@freedi/shared-types';
import { usesArrival } from '@/logic/arrival';
import { isOneTopic } from '@/logic/steps';
import { isSplitSession } from '@/logic/topicPicker';
import { t } from '@/lib/i18n';
import { checkIcon } from '@/components/icons';
import type { ParticipantContext } from '@/components/ParticipantFrame';
import { EventNote } from '@/components/EventNote';
import { ExplanationLink } from '@/components/ExplanationLink';
import { StateBox } from '@/components/StateBox';
import { CancelParticipation } from '@/views/participant/CancelDialog';
import { participantScreenPath } from '@/paths';

const FIRST_NAME_SEPARATOR = /\s+/;
const DONE_ICON_SIZE = 32;
const STEP_ICON_SIZE = 16;

function firstName(fullName: string): string {
	return fullName.trim().split(FIRST_NAME_SEPARATOR)[0];
}

function hasAnswers(
	me: TableAssignmentParticipant,
	session: Pick<TableAssignment, 'settings'>,
): boolean {
	// Nobody chooses a topic in a one-topic event: the name is the whole answer.
	return isOneTopic(session) || me.preferences.length > 0 || me.chosenTableIndex !== undefined;
}

function choicesList(me: TableAssignmentParticipant, topics: TableAssignmentTopic[]): m.Vnode {
	const titles = new Map(topics.map((topic) => [topic.topicId, topic.title]));

	return m(
		'ol.waiting__choices',
		me.preferences.map((topicId, index) =>
			m('li.waiting__choice', { key: topicId }, [
				m('span.waiting__rank', String(index + 1)),
				m('span', { dir: 'auto' }, titles.get(topicId) ?? t('tableAssignment.topic.unknown')),
			]),
		),
	);
}

/** The choices are titled from the topics: show their loading or error, never "unknown" for all. */
function choices(context: ParticipantContext, me: TableAssignmentParticipant): m.Children {
	const { topicsState, topics } = context;

	if (topicsState === 'ready') return choicesList(me, topics);
	if (topicsState === 'loading') return m(StateBox, { kind: 'loading' });

	return m(StateBox, { kind: topicsState, onRetry: context.retryTopics });
}

export function detailsCard(
	context: ParticipantContext,
	me: TableAssignmentParticipant,
	editTo: 'name' | 'preferences' | null,
): m.Vnode {
	const { session } = context;

	return m('section.waiting__card', [
		m('h2.waiting__heading', t('tableAssignment.waiting.details')),
		m('span.waiting__name', { dir: 'auto' }, me.fullName),
		me.preferences.length > 0 ? choices(context, me) : null,
		session.settings.positionQuestion && me.preferences.length > 0
			? m(
					'span.waiting__position',
					t(
						me.position === undefined
							? 'tableAssignment.waiting.positionDeclined'
							: 'tableAssignment.waiting.positionAnswered',
					),
				)
			: null,
		editTo
			? m(
					m.route.Link,
					{
						href: participantScreenPath(session.tableAssignmentId, editTo),
						class: 'btn btn--soft',
					},
					t('tableAssignment.editDetails'),
				)
			: null,
	]);
}

function progressStep(textKey: string, done: boolean): m.Vnode {
	return m('li.waiting__step', [
		m(
			'span.waiting__dot',
			{ class: done ? 'waiting__dot--done' : '', 'aria-hidden': 'true' },
			done ? checkIcon(STEP_ICON_SIZE) : null,
		),
		m('span', t(textKey)),
	]);
}

function whatHappensNow(isOpen: boolean, arrival: { arrived: boolean } | null): m.Vnode {
	// Sessions with an arrival: the day of the event, not "the host closes registration".
	const middle = arrival
		? [
				progressStep('tableAssignment.waiting.step.arrival', arrival.arrived),
				progressStep('tableAssignment.waiting.step.arranging', !isOpen),
			]
		: [
				progressStep(
					isOpen ? 'tableAssignment.waiting.step.closing' : 'tableAssignment.waiting.step.closed',
					!isOpen,
				),
			];

	return m('section.waiting__progress', [
		m('h2.waiting__heading', t('tableAssignment.waiting.next')),
		m('ol.waiting__steps', [
			progressStep('tableAssignment.waiting.step.registered', true),
			...middle,
			progressStep('tableAssignment.waiting.step.published', false),
		]),
	]);
}

/** The wording follows what the person chooses: a topic in a split session, a table in an older free one. */
function modeKey(session: TableAssignment): string {
	return isSplitSession(session) ? 'split' : session.mode;
}

function unfinishedPrompt(context: ParticipantContext, name: string): m.Vnode {
	const { session } = context;

	return m('.waiting__head', [
		m(
			'h1.screen__title.screen__title--page',
			{ dir: 'auto' },
			t('tableAssignment.waiting.unfinished.title', { name }),
		),
		m('p.waiting__lead', t(`tableAssignment.waiting.unfinished.lead.${modeKey(session)}`)),
		m(
			m.route.Link,
			{
				href: participantScreenPath(session.tableAssignmentId, 'preferences'),
				class: 'btn btn--primary btn--cta',
			},
			t(`tableAssignment.waiting.unfinished.button.${modeKey(session)}`),
		),
	]);
}

function savedHeader(name: string, titleKey: string, leadKey: string | null): m.Vnode {
	return m('.waiting__head', [
		m('span.waiting__done-mark', { 'aria-hidden': 'true' }, checkIcon(DONE_ICON_SIZE)),
		m('h1.screen__title.screen__title--page', { dir: 'auto' }, t(titleKey, { name })),
		leadKey ? m('p.waiting__lead', t(leadKey)) : null,
	]);
}

/** What a latecomer is told: the tables are published, and the host will seat them. */
function latecomerNote(): m.Vnode {
	return m('p.notice', { role: 'status' }, t('tableAssignment.waiting.late.note'));
}

/** Saved and waiting, before and after registration closes, and for a latecomer after publishing. */
export const ParticipantWaiting: m.Component<{ context: ParticipantContext }> = {
	view({ attrs }) {
		const { context } = attrs;
		const { me, session } = context;

		if (!me) return null;

		const isOpen = session.status === 'registrationOpen';
		const isLate = session.status === 'published';
		const name = firstName(me.fullName);
		const answered = hasAnswers(me, session);
		const arrivalSession = usesArrival(session);
		const here = arrivalSession && me.arrivedAt !== undefined && !isLate;
		const mayAnswer = isOpen || isLate;
		let editTo: 'name' | 'preferences' | null = null;

		if (answered) editTo = isLate ? 'preferences' : isOpen ? 'name' : null;

		return m('.screen', [
			!answered && mayAnswer
				? unfinishedPrompt(context, name)
				: savedHeader(
						name,
						here
							? 'tableAssignment.arrival.waitingHere'
							: answered
								? 'tableAssignment.waiting.title'
								: 'tableAssignment.waiting.registeredTitle',
						answered
							? isLate
								? 'tableAssignment.waiting.late.lead'
								: 'tableAssignment.waiting.lead'
							: null,
					),
			m(EventNote, { session }),
			m(ExplanationLink, { session }),
			detailsCard(context, me, editTo),
			isLate
				? latecomerNote()
				: whatHappensNow(isOpen, arrivalSession ? { arrived: me.arrivedAt !== undefined } : null),
			isOpen || isLate
				? null
				: m('p.notice', { role: 'note' }, t('tableAssignment.waiting.closedNote')),
			m(CancelParticipation, { context }),
		]);
	},
};
