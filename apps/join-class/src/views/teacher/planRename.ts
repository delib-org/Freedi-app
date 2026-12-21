import m from 'mithril';
import type { ClassPlan } from '@freedi/shared-types';
import { renamePlan } from '@/lib/classPlans';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import { icon } from './ConsoleIcon';

/** Renaming a plan in place on its page: the pencil, then a field with "שמירה" and "ביטול". */

let renaming = false;
let text = '';
let failed = false;

export function resetPlanRename(): void {
	renaming = false;
	text = '';
	failed = false;
}

export const isRenaming = (): boolean => renaming;

async function commit(plan: ClassPlan): Promise<void> {
	const title = text.trim();
	if (!title || title === plan.title) {
		renaming = false;

		return;
	}
	failed = false;
	try {
		await renamePlan(plan.planId, title);
		renaming = false;
	} catch (err) {
		captureException(err, { operation: 'planRename.commit', planId: plan.planId });
		failed = true;
	} finally {
		m.redraw();
	}
}

export function renderRenameButton(plan: ClassPlan): m.Vnode {
	return m(
		'button.icon-btn.plan-overview__rename-btn',
		{
			type: 'button',
			'data-action': 'rename',
			'data-tip': t('classPlan.rename'),
			'aria-label': t('teacher.row.for', { action: t('classPlan.rename'), name: plan.title }),
			onclick: () => {
				text = plan.title;
				renaming = true;
			},
		},
		icon('pencil'),
	);
}

export function renderRenameForm(plan: ClassPlan): m.Vnode {
	return m(
		'form.plan-overview__rename',
		{
			onsubmit: (e: Event) => {
				e.preventDefault();
				void commit(plan);
			},
		},
		[
			m('input.teacher-home__input', {
				type: 'text',
				value: text,
				maxlength: 200,
				'aria-label': t('classPlan.rename'),
				oncreate: (vn: m.VnodeDOM) => (vn.dom as HTMLInputElement).focus(),
				oninput: (e: Event) => {
					text = (e.target as HTMLInputElement).value;
				},
			}),
			m('button.btn.btn--primary.btn--small', { type: 'submit' }, t('plan.save')),
			m(
				'button.btn.btn--tertiary.btn--small',
				{ type: 'button', onclick: () => (renaming = false) },
				t('teacher.new.cancel'),
			),
			failed ? m('p.teacher-home__error', { role: 'alert' }, t('plan.error.save')) : null,
		],
	);
}
