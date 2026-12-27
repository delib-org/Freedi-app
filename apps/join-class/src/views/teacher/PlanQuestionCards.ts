import m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import {
	commitNewCard,
	commitQuestionHint,
	commitQuestionText,
	deleteQuestion,
	fieldValue,
	moveQuestion,
	onInput,
	removeNewCard,
	reorder,
	setNewCardText,
	type NewCard,
} from './planController';
import { MAX_HINT_LENGTH, MAX_QUESTION_LENGTH, hintOf } from './planHelpers';
import { enterAddsNext, field, fieldError } from './planFields';

/** The investigation-question cards of "3. Talking at the tables": a saved card
 *  (drag handle, text, tip, delete) and a card still being typed. */

function focusHandleAfterMove(statementId: string): void {
	m.redraw.sync();
	window.requestAnimationFrame(() => {
		document.querySelector<HTMLElement>(`[data-handle-id="${statementId}"]`)?.focus();
	});
}

function renderHandle(q: Statement, ids: string[], position: number): m.Vnode {
	const drag = reorder.cardAttrs(q.statementId, ids);
	const name = q.statement;

	return m(
		'span.plan-card__handle',
		{
			role: 'button',
			tabindex: '0',
			'data-handle-id': q.statementId,
			title: t('plan.reorder.title'),
			'aria-label': t('plan.reorder.aria', { name, n: position, total: ids.length }),
			draggable: drag.draggable,
			ondragstart: (e: DragEvent) => {
				drag.ondragstart?.(e);
				const card = (e.target as HTMLElement).closest('.plan-card');
				if (card && e.dataTransfer) e.dataTransfer.setDragImage(card, 24, 24);
			},
			ondragend: drag.ondragend,
			onkeydown: (e: KeyboardEvent) => {
				if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
				e.preventDefault();
				moveQuestion(q.statementId, e.key === 'ArrowUp' ? -1 : 1, (n, total) =>
					t('plan.reorder.moved', { n, total }),
				);
				focusHandleAfterMove(q.statementId);
			},
		},
		m('span.plan-card__handle-dots', { 'aria-hidden': 'true' }, '⋮⋮'),
	);
}

/** A needs game's questions wrap, so that a phone shows all of a question. */
const WRAPPED_ROWS = 2;

export interface GuidingCardOptions {
	/** A needs game has no tips: one that a copied question carries is kept, and not shown. */
	noHint?: boolean;
}

export function renderGuidingCard(
	q: Statement,
	index: number,
	ids: string[],
	{ noHint = false }: GuidingCardOptions = {},
): m.Vnode {
	const id = q.statementId;
	const textKey = `${id}:text`;
	const hintKey = `${id}:hint`;
	const drag = reorder.cardAttrs(id, ids);
	const classes = [
		'plan-card',
		reorder.isDragging(id) ? 'plan-card--dragging' : '',
		reorder.isDropTarget(id) ? 'plan-card--drop-target' : '',
	]
		.filter(Boolean)
		.join(' ');

	return m(
		'li',
		{
			key: id,
			class: classes,
			ondragover: drag.ondragover,
			ondragleave: drag.ondragleave,
			ondrop: drag.ondrop,
		},
		[
			renderHandle(q, ids, index + 1),
			m('.plan-card__main', [
				field({
					key: textKey,
					label: t('plan.question.label', { n: index + 1 }),
					value: fieldValue(textKey, q.statement),
					placeholder: t('plan.question.placeholder'),
					max: MAX_QUESTION_LENGTH,
					className: 'plan-card__text',
					rows: noHint ? WRAPPED_ROWS : undefined,
					onValue: (v) => onInput(textKey, v, MAX_QUESTION_LENGTH),
					onCommit: () => commitQuestionText(id, q.statement),
					onEnter: enterAddsNext(() => commitQuestionText(id, q.statement)),
				}),
				noHint
					? null
					: field({
							key: hintKey,
							label: `${t('plan.question.label', { n: index + 1 })}: ${t('plan.hint.label')}`,
							value: fieldValue(hintKey, hintOf(q)),
							placeholder: t('plan.hint.placeholder'),
							max: MAX_HINT_LENGTH,
							className: 'plan-card__hint',
							onValue: (v) => onInput(hintKey, v, MAX_HINT_LENGTH),
							onCommit: () => commitQuestionHint(id, hintOf(q)),
						}),
				fieldError(textKey),
				fieldError(hintKey),
				fieldError(`${id}:del`),
			]),
			m(
				'button.btn.btn--tertiary.btn--small.plan-card__delete',
				{
					type: 'button',
					'aria-label': t('plan.delete.aria', { name: q.statement }),
					onclick: () => deleteQuestion(id),
				},
				t('plan.delete'),
			),
		],
	);
}

export function renderNewCard(card: NewCard, index: number): m.Vnode {
	return m('li.plan-card.plan-card--new', { key: card.key }, [
		m('span.plan-card__handle.plan-card__handle--idle', { 'aria-hidden': 'true' }, '⋮⋮'),
		m('.plan-card__main', [
			field({
				key: card.key,
				label: t('plan.question.label', { n: index + 1 }),
				value: card.text,
				placeholder: t('plan.question.placeholder'),
				max: MAX_QUESTION_LENGTH,
				className: 'plan-card__text',
				disabled: card.creating,
				onValue: (v) => setNewCardText(card, v, MAX_QUESTION_LENGTH),
				onCommit: () => commitNewCard(card),
				onEnter: enterAddsNext(() => commitNewCard(card)),
			}),
			card.failed
				? m('.plan-card__error', { role: 'alert' }, [
						m('span', t('plan.error.save')),
						m(
							'button.btn.btn--tertiary.btn--small',
							{ type: 'button', onclick: () => commitNewCard(card) },
							t('plan.error.retry'),
						),
					])
				: null,
		]),
		m(
			'button.btn.btn--tertiary.btn--small.plan-card__delete',
			{ type: 'button', disabled: card.creating, onclick: () => removeNewCard(card) },
			t('plan.delete'),
		),
	]);
}
