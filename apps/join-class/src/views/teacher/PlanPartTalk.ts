import m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { addNewCard, getFieldError, getVisibleNewCards, reorder } from './planController';
import { fieldError } from './planFields';
import {
	OWN_QUESTIONS_KEY,
	PROPOSALS_TURNS_KEY,
	PROPOSAL_LIMIT_KEY,
	SPEAK_SECONDS_KEY,
	ownQuestionsControl,
	proposalLimitControl,
	proposalLimitShown,
	proposalsTurnsControl,
	proposalsTurnsShown,
	speakSecondsShown,
	speakTimeControl,
} from './planLessonSettings';
import { MoreOptions, renderPart } from './planParts';
import { talkSummary } from './planPartSummaries';
import { subHead } from './planSectionHead';
import { renderGuidingCard, renderNewCard } from './PlanQuestionCards';

/** "3. Talking at the tables": the investigation questions, whether students may
 *  write their own, and behind "more options" the speaking time, turns and proposal limit. */

function timers(): m.Children {
	return [
		speakTimeControl(),
		fieldError(SPEAK_SECONDS_KEY),
		proposalsTurnsControl(),
		fieldError(PROPOSALS_TURNS_KEY),
		proposalLimitControl(),
		fieldError(PROPOSAL_LIMIT_KEY),
	];
}

function orderError(): m.Children {
	const retry = getFieldError('order');
	if (!retry) return null;

	return m('.plan-card__error', { role: 'alert' }, [
		m('span', t('plan.error.save')),
		m(
			'button.btn.btn--tertiary.btn--small',
			{ type: 'button', onclick: retry },
			t('plan.error.retry'),
		),
	]);
}

export function renderTalkPart(guiding: Statement[]): m.Vnode {
	const ids = guiding.map((g) => g.statementId);
	const extra = getVisibleNewCards(guiding);
	const total = guiding.length + extra.length;
	const summary = talkSummary(speakSecondsShown(), proposalsTurnsShown(), proposalLimitShown());

	return renderPart('talk', null, [
		m('div.plan__tables', { role: 'group', 'aria-labelledby': 'plan-tables-title' }, [
			subHead('plan-tables-title', t('plan.tables.title'), t('plan.tables.help')),
			total === 0 ? m('p.plan__empty', t('plan.empty')) : null,
			m('ul.plan__list', reorder.listAttrs(), [
				...guiding.map((q, i) => renderGuidingCard(q, i, ids)),
				...extra.map((c, i) => renderNewCard(c, guiding.length + i)),
			]),
			m(
				'button.plan__add',
				{ type: 'button', onclick: addNewCard },
				m('span.plan__add-label', t('plan.add')),
			),
			ownQuestionsControl(total),
			fieldError(OWN_QUESTIONS_KEY),
			orderError(),
		]),
		m(MoreOptions, { id: 'talk', summary }, timers()),
	]);
}
