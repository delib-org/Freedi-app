import m from 'mithril';
import { t } from '@/lib/i18n';
import { startPathOf } from '@/lib/lessonLinks';
import { flushAll, hasAnyError, isFlushing } from '../planController';
import { PLANNING_PATH } from '../TeacherDoors';
import type { PlanState } from '../planReadinessView';
import { goToStep, goToTarget } from './editorState';
import { EDITOR_STEPS, stepBeside, stepOfGap, type EditorStep } from './editorSteps';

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

export interface EditorBarAttrs {
	step: EditorStep;
	planId: string;
	gameId: string;
	state: PlanState;
	/** An archived plan or activity is read and edited, but not played. */
	archived: boolean;
}

function goldButton(action: string, label: string, onclick: () => void): m.Vnode {
	return m(
		'button.btn.btn--gold.btn--big',
		{ type: 'button', 'data-action': action, disabled: isFlushing(), onclick },
		label,
	);
}

/**
 * The gold way on: the next step; on the last one, the first field that is still missing, and once
 * nothing is, the class. That is where planning ends and playing begins (planning IA 5).
 */
function renderWayOn({ step, planId, gameId, state, archived }: EditorBarAttrs): m.Children {
	const after = stepBeside(step, 1);
	if (after) return goldButton('step-next', t('needsEditor.next'), () => goToStep(after));
	if (archived) return null;
	const gap = state.lines.find((line) => stepOfGap(line.key) !== null);
	const gapStep = gap ? stepOfGap(gap.key) : null;
	if (gap && gapStep) {
		return goldButton('continue-plan', t('classPlan.continue'), () =>
			goToTarget({ step: gapStep, field: gap.key }),
		);
	}

	return goldButton(
		'play-plan',
		t('teacher.lesson.new'),
		() => void leaveTo(startPathOf(planId, { gameId, fromPlanning: true })),
	);
}

export function renderEditorBar(attrs: EditorBarAttrs): m.Vnode {
	const { step } = attrs;
	const before = stepBeside(step, -1);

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
		renderWayOn(attrs),
	]);
}
