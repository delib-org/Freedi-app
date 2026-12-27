import m from 'mithril';
import { t } from '@/lib/i18n';
import { startPathOf } from '@/lib/lessonLinks';
import { flushAll, hasAnyError, isFlushing } from '../planController';
import { PLANNING_PATH } from '../TeacherDoors';
import type { PlanState } from '../planReadinessView';
import { goToStep, goToTarget } from './editorState';
import { EDITOR_STEPS, stepBeside, stepOfGap, type EditorStep } from './editorSteps';

/**
 * The bottom of the editor: back, "סיום ושמירה", where we are, and the way on. One button is gold:
 * the next step, and on the last step "סיום ושמירה" (Trello kf2q8rYZ). The fields save by
 * themselves; leaving waits for what is still being saved, and a failure keeps the teacher here
 * with "try again".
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

const BUTTON_LOOK = {
	main: 'btn--gold btn--big',
	second: 'btn--secondary',
	quiet: 'btn--tertiary',
} as const;

function barButton(
	look: keyof typeof BUTTON_LOOK,
	action: string,
	label: string,
	onclick: () => void,
): m.Vnode {
	return m(
		'button.btn',
		{
			type: 'button',
			class: BUTTON_LOOK[look],
			'data-action': action,
			disabled: isFlushing(),
			onclick,
		},
		label,
	);
}

function finishButton(look: 'main' | 'quiet'): m.Vnode {
	return barButton(look, 'finish-plan', t('plan.finish'), () => void leaveTo(PLANNING_PATH));
}

/**
 * Beside "סיום ושמירה" on the last step: the first field that is still missing, and once nothing
 * is, the class. That is where planning ends and playing begins (planning IA 5).
 */
function renderAfterPlanning({ planId, gameId, state, archived }: EditorBarAttrs): m.Children {
	if (archived) return null;
	const gap = state.lines.find((line) => stepOfGap(line.key) !== null);
	const gapStep = gap ? stepOfGap(gap.key) : null;
	if (gap && gapStep) {
		return barButton('second', 'continue-plan', t('classPlan.continue'), () =>
			goToTarget({ step: gapStep, field: gap.key }),
		);
	}

	return barButton(
		'second',
		'play-plan',
		t('teacher.lesson.new'),
		() => void leaveTo(startPathOf(planId, { gameId, fromPlanning: true })),
	);
}

export function renderEditorBar(attrs: EditorBarAttrs): m.Vnode {
	const { step } = attrs;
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
		after ? finishButton('quiet') : null,
		renderSaveState(),
		m(
			'span.needs-editor-bar__place',
			t('needsEditor.place', { n: EDITOR_STEPS.indexOf(step) + 1, total: EDITOR_STEPS.length }),
		),
		after
			? barButton('main', 'step-next', t('needsEditor.next'), () => goToStep(after))
			: [renderAfterPlanning(attrs), finishButton('main')],
	]);
}
