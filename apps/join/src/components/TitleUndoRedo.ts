import m from 'mithril';
import { t } from '@/lib/i18n';
import { updateQuestionTitle } from '@/lib/store';
import { logError } from '@/lib/logError';
import { canUndoTitle, canRedoTitle, stepTitle, type TitleStep } from '@/lib/titleHistory';

interface TitleUndoRedoAttrs {
	statementId: string;
	canEdit: boolean;
	/** Extra BEM class so the host view can place the controls. */
	className?: string;
}

let busyId: string | null = null;

async function applyStep(statementId: string, step: TitleStep): Promise<void> {
	if (busyId) return;
	const title = stepTitle(statementId, step);
	if (title === null) return;
	busyId = statementId;
	m.redraw();
	try {
		// A real edit: the previous/next title is written back to Firestore.
		await updateQuestionTitle(statementId, title);
	} catch (err) {
		// Put the cursor back so the button still offers the same step.
		stepTitle(statementId, step === 'undo' ? 'redo' : 'undo');
		logError(err, { operation: 'TitleUndoRedo.applyStep', statementId, metadata: { step } });
	} finally {
		busyId = null;
		m.redraw();
	}
}

const UndoIcon = (): m.Vnode =>
	m(
		'svg',
		{
			viewBox: '0 0 24 24',
			fill: 'none',
			stroke: 'currentColor',
			'stroke-width': '2',
			'stroke-linecap': 'round',
			'stroke-linejoin': 'round',
			'aria-hidden': 'true',
			focusable: 'false',
		},
		[m('path', { d: 'M9 14L4 9l5-5' }), m('path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11' })],
	);

const RedoIcon = (): m.Vnode =>
	m(
		'svg',
		{
			viewBox: '0 0 24 24',
			fill: 'none',
			stroke: 'currentColor',
			'stroke-width': '2',
			'stroke-linecap': 'round',
			'stroke-linejoin': 'round',
			'aria-hidden': 'true',
			focusable: 'false',
		},
		[m('path', { d: 'M15 14l5-5-5-5' }), m('path', { d: 'M20 9H9.5a5.5 5.5 0 0 0 0 11H13' })],
	);

function renderButton(statementId: string, step: TitleStep, enabled: boolean): m.Vnode {
	const label = step === 'undo' ? t('admin.title_undo') : t('admin.title_redo');

	return m(
		'button.title-history__btn.main-hub__question-card-control',
		{
			type: 'button',
			title: label,
			'aria-label': label,
			disabled: !enabled || busyId !== null,
			onclick: (e: MouseEvent) => {
				e.stopPropagation();
				void applyStep(statementId, step);
			},
		},
		step === 'undo' ? UndoIcon() : RedoIcon(),
	);
}

/** Undo / redo through the titles saved during this visit. Renders nothing for
 *  non-editors, or until this visit has saved at least one title. */
export const TitleUndoRedo: m.Component<TitleUndoRedoAttrs> = {
	view(vnode) {
		const { statementId, canEdit, className } = vnode.attrs;
		const undoable = canUndoTitle(statementId);
		const redoable = canRedoTitle(statementId);
		if (!canEdit || (!undoable && !redoable)) return null;

		return m('.title-history', { class: className, role: 'group' }, [
			renderButton(statementId, 'undo', undoable),
			renderButton(statementId, 'redo', redoable),
		]);
	},
};
