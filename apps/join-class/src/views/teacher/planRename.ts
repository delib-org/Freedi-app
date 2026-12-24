import m from 'mithril';
import type { ClassPlan } from '@freedi/shared-types';
import { renamePlan } from '@/lib/classPlans';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';

/** Renaming a plan in place, on its card or in its editor: a field with "שמירה" and "ביטול". */

/** The plan being renamed (one at a time). */
let renaming: string | null = null;
let text = '';
let failed = false;

export function resetPlanRename(): void {
	renaming = null;
	text = '';
	failed = false;
}

export const isRenaming = (planId: string): boolean => renaming === planId;

async function commit(plan: ClassPlan): Promise<void> {
	const title = text.trim();
	if (!title || title === plan.title) {
		renaming = null;

		return;
	}
	failed = false;
	try {
		await renamePlan(plan.planId, title);
		renaming = null;
	} catch (err) {
		captureException(err, { operation: 'planRename.commit', planId: plan.planId });
		failed = true;
	} finally {
		m.redraw();
	}
}

export function startRename(plan: ClassPlan): void {
	text = plan.title;
	failed = false;
	renaming = plan.planId;
}

export function renderRenameForm(plan: ClassPlan): m.Vnode {
	return m(
		'form.plan-rename',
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
				{ type: 'button', onclick: () => (renaming = null) },
				t('teacher.new.cancel'),
			),
			failed ? m('p.teacher-home__error', { role: 'alert' }, t('plan.error.save')) : null,
		],
	);
}
