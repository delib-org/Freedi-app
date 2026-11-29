import m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { logError } from '@/lib/logError';
import {
	planSubQuestionDeletion,
	deleteSubQuestion,
	type SubQuestionDeletionPlan,
} from '@/lib/subQuestionDeletion';
import { isPermissionDenied } from '@/lib/statementTreeDeletion';

interface DeleteSubQuestionModalAttrs {
	question: Statement;
	onClose: () => void;
}

// One dialog at a time on the hub, so module state is enough.
let plan: SubQuestionDeletionPlan | null = null;
let planFailed = false;
let deleting = false;
let deleteFailed = false;

async function loadPlan(question: Statement): Promise<void> {
	try {
		plan = await planSubQuestionDeletion(question);
	} catch (err) {
		planFailed = true;
		logError(err, {
			operation: 'DeleteSubQuestionModal.loadPlan',
			statementId: question.statementId,
		});
	} finally {
		m.redraw();
	}
}

async function confirmDelete(question: Statement, onClose: () => void): Promise<void> {
	if (deleting) return;
	deleting = true;
	deleteFailed = false;
	m.redraw();
	try {
		await deleteSubQuestion(question);
		onClose();
	} catch (err) {
		// permission-denied shows the same failure message; only other errors are reported.
		deleteFailed = true;
		if (!isPermissionDenied(err)) {
			logError(err, {
				operation: 'DeleteSubQuestionModal.confirmDelete',
				statementId: question.statementId,
			});
		}
		// Show what is really left (a long cascade can partly succeed).
		await loadPlan(question);
	} finally {
		deleting = false;
		m.redraw();
	}
}

/** Confirm dialog for deleting a sub-question; says how many answers go with it. */
export const DeleteSubQuestionModal: m.Component<DeleteSubQuestionModalAttrs> = {
	oninit(vnode) {
		plan = null;
		planFailed = false;
		deleting = false;
		deleteFailed = false;
		void loadPlan(vnode.attrs.question);
	},

	view(vnode) {
		const { question, onClose } = vnode.attrs;
		const canConfirm = plan !== null && !deleting;
		const message = plan
			? t('mainHub.delete.message', { name: question.statement, count: plan.answers })
			: planFailed
				? t('mainHub.delete.countFailed')
				: t('mainHub.delete.counting');

		return m(
			'.modal__overlay',
			{
				role: 'alertdialog',
				'aria-modal': 'true',
				'aria-label': t('mainHub.delete.title'),
				onclick: (e: Event) => {
					if (e.target === e.currentTarget && !deleting) onClose();
				},
				onkeydown: (e: KeyboardEvent) => {
					if (e.key === 'Escape' && !deleting) onClose();
				},
			},
			m('.modal__body', [
				m('h2.modal__title', t('mainHub.delete.title')),
				m('p.modal__text', { 'aria-live': 'polite' }, message),
				deleteFailed
					? m(
							'p.modal__text.delete-subquestion__error',
							{ role: 'alert' },
							t('mainHub.delete.failed', { count: plan?.answers ?? 0 }),
						)
					: null,
				m('.modal__actions', [
					m(
						'button.btn.btn--secondary.btn--small',
						{ type: 'button', disabled: deleting, onclick: onClose },
						t('mainHub.delete.cancel'),
					),
					m(
						'button.btn.btn--primary.btn--small.delete-subquestion__confirm',
						{
							type: 'button',
							disabled: !canConfirm,
							'aria-busy': deleting ? 'true' : undefined,
							onclick: () => void confirmDelete(question, onClose),
						},
						deleting ? t('mainHub.delete.busy') : t('mainHub.delete.confirm'),
					),
				]),
			]),
		);
	},
};
