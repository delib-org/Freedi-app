import m from 'mithril';
import { t } from '@/lib/i18n';
import { planPathOf } from '@/lib/lessonLinks';
import { flushAll, hasAnyError, isFlushing } from '../planController';
import { PLANNING_PATH } from '../TeacherDoors';
import { goToStep } from './editorState';
import { EDITOR_STEPS, stepBeside, type EditorStep } from './editorSteps';

/**
 * The bottom of the editor: back, "שמירה וסיום", where we are, and the gold way on. The fields
 * save by themselves; leaving waits for what is still being saved, and a failure keeps the
 * teacher here with "try again".
 */

/** Leaves once everything is saved. */
async function leaveTo(path: string): Promise<void> {
	await flushAll();
	if (!hasAnyError()) m.route.set(path);
}

function saveWords(): string {
	return t(isFlushing() ? 'plan.saving' : 'plan.saved');
}

function renderSaveState(): m.Vnode {
	if (hasAnyError() && !isFlushing()) {
		return m('.needs-editor-bar__saved.needs-editor-bar__saved--failed', { role: 'alert' }, [
			m('span', t('plan.error.save')),
			m(
				'button.btn.btn--tertiary.btn--small',
				{ type: 'button', onclick: () => void flushAll() },
				t('plan.error.retry'),
			),
		]);
	}

	return m('p.needs-editor-bar__saved', { role: 'status' }, saveWords());
}

export function renderEditorBar(step: EditorStep, planId: string, gameId: string): m.Vnode {
	const before = stepBeside(step, -1);
	const after = stepBeside(step, 1);

	return m('.needs-editor-bar', { role: 'group', 'aria-label': t('plan.bar.aria') }, [
		m(
			'button.btn.btn--secondary',
			{
				type: 'button',
				'data-action': 'step-back',
				disabled: before === null,
				onclick: () => (before ? goToStep(before) : undefined),
			},
			t('needsEditor.back'),
		),
		m(
			'button.btn.btn--tertiary',
			{
				type: 'button',
				'data-action': 'finish-plan',
				disabled: isFlushing(),
				onclick: () => void leaveTo(PLANNING_PATH),
			},
			t('plan.finish'),
		),
		renderSaveState(),
		m(
			'span.needs-editor-bar__place',
			t('needsEditor.place', { n: EDITOR_STEPS.indexOf(step) + 1, total: EDITOR_STEPS.length }),
		),
		m(
			'button.btn.btn--gold.btn--big',
			{
				type: 'button',
				'data-action': after ? 'step-next' : 'play-plan',
				disabled: isFlushing(),
				onclick: () =>
					after ? goToStep(after) : void leaveTo(`${planPathOf(planId)}?start=${gameId}`),
			},
			after ? t('needsEditor.next') : t('teacher.lesson.new'),
		),
	]);
}
