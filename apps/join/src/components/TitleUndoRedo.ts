import m from 'mithril';
import { t } from '@/lib/i18n';
import { readQuestionTitle, saveQuestionTitleStrict } from '@/lib/store';
import { logError } from '@/lib/logError';
import { canUndoTitle, canRedoTitle, type TitleStep } from '@/lib/titleHistory';
import { applyTitleStep } from '@/lib/titleStep';

interface TitleUndoRedoAttrs {
	statementId: string;
	canEdit: boolean;
	/** Extra BEM class so the host view can place the controls. */
	className?: string;
}

/** How long the "changed by someone else" notice stays up. */
const NOTICE_MS = 6000;

let busyId: string | null = null;
let conflictId: string | null = null;

async function applyStep(statementId: string, step: TitleStep): Promise<void> {
	if (busyId) return;
	busyId = statementId;
	conflictId = null;
	m.redraw();
	try {
		// A real edit: the previous/next title is written back to Firestore, but
		// only if nobody else renamed the question since this history last saved.
		const result = await applyTitleStep(statementId, step, {
			readTitle: readQuestionTitle,
			writeTitle: saveQuestionTitleStrict,
		});
		if (result === 'conflict') {
			conflictId = statementId;
			setTimeout(() => {
				if (conflictId === statementId) conflictId = null;
				m.redraw();
			}, NOTICE_MS);
		}
	} catch (err) {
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
		const conflict = conflictId === statementId;
		if (!canEdit || (!undoable && !redoable && !conflict)) return null;

		return m('.title-history', { class: className, role: 'group' }, [
			undoable || redoable ? renderButton(statementId, 'undo', undoable) : null,
			undoable || redoable ? renderButton(statementId, 'redo', redoable) : null,
			conflict
				? m('span.title-history__notice', { role: 'status' }, t('admin.title_conflict'))
				: null,
		]);
	},
};
