import m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { setSubQuestionHidden } from '@/lib/store';
import type { DragReorder } from '@/lib/dragReorder';
import { EditableTitle, isTitleEditing, startTitleEdit } from '@/components/EditableTitle';
import { TitleUndoRedo } from '@/components/TitleUndoRedo';

export function getStatementBody(s: Statement): string | null {
	// `description` is the cloud-function-cached preview built from child
	// paragraph sub-statements (`statementType === paragraph`), capped at
	// ~200 chars. Using it here is intentional — it saves an extra Firestore
	// query on the hub. `brief` is the admin-authored tagline fallback.
	// The legacy embedded `paragraphs[]` array is no longer the source of truth.
	if (s.description) return s.description;
	if (s.brief) return s.brief;

	return null;
}

// --- Inline SVG icons --------------------------------------------------------
// Inlined (rather than imported assets) so they inherit `currentColor` from
// the surrounding BEM class and follow every theme without an extra request.

// Leading badge on a sub-question card: a white question mark inside a filled
// round disc. The disc takes its colour from `currentColor` (set on the
// wrapper class) and the glyph is painted in the paper colour so it reads as
// white on the blue disc across themes.
const QuestionMarkIcon = (): m.Vnode =>
	m(
		'svg',
		{
			viewBox: '0 0 24 24',
			'aria-hidden': 'true',
			focusable: 'false',
		},
		[
			m('circle', { cx: '12', cy: '12', r: '12', fill: 'currentColor' }),
			m('path', {
				d: 'M9.1 9.2a3 3 0 0 1 5.83 1c0 2-3 3-3 3',
				fill: 'none',
				stroke: 'var(--text-inverse, #fff)',
				'stroke-width': '2',
				'stroke-linecap': 'round',
				'stroke-linejoin': 'round',
			}),
			m('path', {
				d: 'M12 17.2h.01',
				fill: 'none',
				stroke: 'var(--text-inverse, #fff)',
				'stroke-width': '2.4',
				'stroke-linecap': 'round',
			}),
		],
	);

// Hide / unhide toggle icons (admin only). Replaces the previous 🙈 / 👁️
// emoji, which rendered as a monkey face and read as decoration rather than
// as a control.
const EyeIcon = (): m.Vnode =>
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
		[
			m('path', { d: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z' }),
			m('circle', { cx: '12', cy: '12', r: '3' }),
		],
	);

const EyeOffIcon = (): m.Vnode =>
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
		[
			m('path', {
				d: 'M10.6 6.2A9.9 9.9 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-2.5 3.2M6.3 7.8A17 17 0 0 0 2 12s3.6 6 10 6a9.7 9.7 0 0 0 3.4-.6',
			}),
			m('path', { d: 'M9.9 9.9a3 3 0 0 0 4.2 4.2' }),
			m('path', { d: 'M3 3l18 18' }),
		],
	);

const PencilIcon = (): m.Vnode =>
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
		[m('path', { d: 'M12 20h9' }), m('path', { d: 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z' })],
	);

const TrashIcon = (): m.Vnode =>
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
		[
			m('path', { d: 'M3 6h18' }),
			m('path', { d: 'M8 6V4h8v2' }),
			m('path', { d: 'M19 6l-1 14H6L5 6' }),
			m('path', { d: 'M10 11v6M14 11v6' }),
		],
	);

export interface SubQuestionCardAttrs {
	/** Asks the hub to open the delete confirmation for this question. */
	onDelete: (question: Statement) => void;
	question: Statement;
	mainId: string;
	admin: boolean;
	canNavigate: boolean;
	currentIds: string[];
	reorder: DragReorder;
}

function renderCard(attrs: SubQuestionCardAttrs): m.Vnode {
	const { question: q, mainId, admin, canNavigate, currentIds, reorder, onDelete } = attrs;
	const isHidden = q.hide === true;
	const dragging = admin && reorder.isDragging(q.statementId);
	const isDropTarget = admin && reorder.isDropTarget(q.statementId);

	const classes = [
		'main-hub__question-card',
		admin ? 'main-hub__question-card--admin' : null,
		canNavigate ? 'main-hub__question-card--interactive' : null,
		isHidden ? 'main-hub__question-card--hidden' : null,
		dragging ? 'main-hub__question-card--dragging' : null,
		isDropTarget ? 'main-hub__question-card--drop-target' : null,
	].filter(Boolean);

	return m(
		'div',
		{
			key: q.statementId,
			class: classes.join(' '),
			role: canNavigate ? 'button' : undefined,
			tabindex: canNavigate ? '0' : undefined,
			'aria-disabled': canNavigate ? undefined : 'true',
			...reorder.cardAttrs(q.statementId, currentIds),
			onclick: canNavigate
				? (e: MouseEvent) => {
						// Don't navigate when the click came from a control inside
						// the card (drag handle, hide button) — those handlers stop
						// propagation, but be defensive in case a child forgets.
						const target = e.target as HTMLElement;
						if (target.closest('.main-hub__question-card-control')) return;
						m.route.set(`/m/${mainId}/q/${q.statementId}`);
					}
				: undefined,
			onkeydown: canNavigate
				? (e: KeyboardEvent) => {
						// Keys pressed on a control inside the card (pencil, hide,
						// delete) belong to that control, not to the card.
						if (e.target !== e.currentTarget) return;
						if (e.key === 'Enter' || e.key === ' ') {
							e.preventDefault();
							m.route.set(`/m/${mainId}/q/${q.statementId}`);
						}
					}
				: undefined,
		},
		[
			admin
				? m(
						'span.main-hub__question-card-handle.main-hub__question-card-control',
						{
							'aria-hidden': 'true',
							title: t('mainHub.reorder.handle'),
							// Stop click bubbling so the card's onclick doesn't
							// navigate when the user clicks the handle area.
							onclick: (e: MouseEvent) => {
								e.stopPropagation();
							},
						},
						'⋮⋮',
					)
				: null,
			m('span.main-hub__question-card-icon', { 'aria-hidden': 'true' }, QuestionMarkIcon()),
			m('.main-hub__question-card-body', [
				// Admins rename right here via the pencil; tapping the title opens
				// the question like it does for everyone else.
				m(EditableTitle, {
					statementId: q.statementId,
					value: q.statement,
					canEdit: admin,
					as: 'div',
					className: 'main-hub__question-title',
					editVia: 'pencil',
				}),
				(() => {
					const body = getStatementBody(q);

					return body ? m('.main-hub__question-description', body) : null;
				})(),
				isHidden ? m('span.main-hub__question-card-hidden-tag', t('mainHub.hidden.tag')) : null,
			]),
			m(TitleUndoRedo, {
				statementId: q.statementId,
				canEdit: admin,
				className: 'title-history--card',
			}),
			admin && !isTitleEditing(q.statementId)
				? m(
						'button.main-hub__question-card-hide.main-hub__question-card-edit.main-hub__question-card-control',
						{
							type: 'button',
							'aria-label': t('mainHub.editTitle.aria', { name: q.statement }),
							title: t('mainHub.editTitle.tooltip'),
							onclick: (e: MouseEvent) => {
								e.stopPropagation();
								startTitleEdit(q.statementId, q.statement);
							},
						},
						PencilIcon(),
					)
				: null,
			admin
				? m(
						'button.main-hub__question-card-hide.main-hub__question-card-control',
						{
							type: 'button',
							'aria-label': isHidden
								? t('mainHub.hidden.unhideAria', { name: q.statement })
								: t('mainHub.hidden.hideAria', { name: q.statement }),
							title: isHidden ? t('mainHub.hidden.unhide') : t('mainHub.hidden.hide'),
							onclick: (e: MouseEvent) => {
								e.stopPropagation();
								void setSubQuestionHidden(q.statementId, !isHidden);
							},
						},
						isHidden ? EyeIcon() : EyeOffIcon(),
					)
				: null,
			admin
				? m(
						'button.main-hub__question-card-hide.main-hub__question-card-delete.main-hub__question-card-control',
						{
							type: 'button',
							'aria-label': t('mainHub.delete.aria', { name: q.statement }),
							title: t('mainHub.delete.tooltip'),
							onclick: (e: MouseEvent) => {
								e.stopPropagation();
								onDelete(q);
							},
						},
						TrashIcon(),
					)
				: null,
		],
	);
}

/** One sub-question row on the main hub: drag handle, title (renamable for
 *  editors), description, undo/redo, hide toggle. */
export const SubQuestionCard: m.Component<SubQuestionCardAttrs> = {
	view(vnode) {
		return renderCard(vnode.attrs);
	},
};
