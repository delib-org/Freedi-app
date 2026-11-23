import m from 'mithril';
import { Statement } from '@freedi/shared-types';
import { ensureUser, getUserState } from '@/lib/user';
import {
	loadMainStatement,
	getMainStatement,
	getSubQuestions,
	subscribeMainStatement,
	subscribeSubQuestions,
	createSubQuestion,
	setSubQuestionsOrder,
	isParticipantNavigationAllowed,
} from '@/lib/store';
import { checkAdminStatus, isAdmin } from '@/lib/admin';
import { markOpenedInJoin } from '@/lib/joinSubscriptions';
import { t } from '@/lib/i18n';
import { WizColFooter } from '@/components/WizColFooter';
import { FacilitatorPanel } from '@/components/FacilitatorPanel';
import { BackButton } from '@/components/BackButton';
import { QRShare } from '@/components/QRShare';
import { SummarySection } from '@/components/SummarySection';
import { EditableTitle } from '@/components/EditableTitle';
import { TitleUndoRedo } from '@/components/TitleUndoRedo';
import { DeleteSubQuestionModal } from '@/components/DeleteSubQuestionModal';
import { SubQuestionCard, getStatementBody } from '@/components/SubQuestionCard';
import { SplashLoader } from '@/views/Splash';
import { createDragReorder } from '@/lib/dragReorder';
import { BrandLogo } from '@/components/BrandLogo';
import type { Unsubscribe } from '@/lib/firebase';

let loading = true;
let error: string | null = null;
let mainUnsub: Unsubscribe | null = null;
let subUnsub: Unsubscribe | null = null;

// --- Admin-only sub-question creation form -----------------------------------
let createInput = '';
let creating = false;
let createError: string | null = null;

// --- Admin-only delete confirmation (the sub-question awaiting a yes/no) -----
let pendingDelete: Statement | null = null;

// --- Admin-only drag-and-drop reorder ---------------------------------------
// The controller owns the draggingId / dropTargetId / pendingOrder state and
// the event-handler bundles. It's a module-level singleton so the live drag
// state survives intra-route redraws; `oninit()` resets it on every fresh
// hub mount so a leftover drop-target highlight from a previous visit can't
// linger across navigations.
const subQuestionReorder = createDragReorder({
	onCommit: (orderedIds) => setSubQuestionsOrder(orderedIds),
	enabled: () => isAdmin(),
});

export const MainHub: m.Component = {
	async oninit() {
		error = null;
		createInput = '';
		creating = false;
		createError = null;
		pendingDelete = null;
		subQuestionReorder.reset();

		const mainId = m.route.param('mid');
		if (!mainId) {
			error = t('solutions.error.no_id');
			loading = false;
			m.redraw();

			return;
		}

		// Returning from `/m/:mid/q/:qid` to `/m/:mid` — the store still holds
		// `mainStatement` and `subQuestions[]` from the first hub visit, since
		// Solutions only writes to `question`/`allOptions`. When the cached
		// `mainStatement` matches the requested mainId, render immediately and
		// re-attach subscriptions in the background so the view stays live.
		// Cold opens (deep link, refresh) take the original async path.
		const cachedMain = getMainStatement();
		const primed = cachedMain?.statementId === mainId;
		loading = !primed;
		if (primed) m.redraw();

		try {
			await ensureUser();
			if (!primed) {
				await loadMainStatement(mainId);
			}
			// Resolve admin status against the main statement so the facilitator
			// panel handle is visible to admins even on the hub (where no specific
			// question is in scope yet). Per-question status is re-resolved on
			// navigation into Solutions. On a primed return visit, `isAdmin()`
			// is already cached from the first hub visit — calling
			// `checkAdminStatus` again is a cheap re-confirm that doesn't block
			// the first paint.
			const main = getMainStatement();
			if (main) {
				await checkAdminStatus(mainId, main.creatorId);
				// Once admin is confirmed, mark this workspace in Firestore so it
				// shows up on the Main page list (per-user, cross-device).
				// Non-admin visitors don't get their visit persisted — the list is
				// "workspaces I run", not "workspaces I've seen". Fire-and-forget;
				// a failure here shouldn't block the hub from rendering.
				if (isAdmin()) {
					const user = getUserState().user;
					if (user) {
						void markOpenedInJoin(main, user.uid, user.displayName ?? '').catch((err) => {
							console.error('[MainHub] markOpenedInJoin failed:', err);
						});
					}
				}
			}
			mainUnsub = subscribeMainStatement(mainId);
			subUnsub = subscribeSubQuestions(mainId);
		} catch (err) {
			console.error('[MainHub] Failed to load:', err);
			error = t('solutions.error.failed');
		} finally {
			loading = false;
			m.redraw();
		}
	},

	onremove() {
		if (mainUnsub) {
			mainUnsub();
			mainUnsub = null;
		}
		if (subUnsub) {
			subUnsub();
			subUnsub = null;
		}
	},

	view() {
		if (loading) {
			return m(SplashLoader);
		}

		if (error) {
			return m('.main-hub', m('.main-hub__empty', error));
		}

		const main = getMainStatement();
		if (!main) {
			return m('.main-hub', m('.main-hub__empty', t('solutions.error.not_found')));
		}

		// `applyOrder` returns the optimistic post-drop ordering when a commit
		// is in flight; otherwise it returns the live snapshot untouched.
		const subsRaw = getSubQuestions();
		const subs = subQuestionReorder.applyOrder(subsRaw, (s) => s.statementId);
		const currentIds = subs.map((s) => s.statementId);
		const accentColor = main.color || 'var(--terra-500)';
		const admin = isAdmin();
		// Participants can open a sub-question only when the facilitator has
		// switched on hub navigation; otherwise the cards stay inert and
		// `powerFollowMe` remains the only way into a question.
		const canNavigate = admin || isParticipantNavigationAllowed();
		const mainId = main.statementId;

		return m('.main-hub', { style: `--q-accent: ${accentColor}` }, [
			// Admin-only return path to /. The BackButton self-gates on
			// `isAdmin()`, so participants visiting via a share link never see it.
			m(BackButton, { to: '/' }),
			m('.main-hub__brand', [m(BrandLogo, { size: 64, className: 'main-hub__logo' })]),
			m(EditableTitle, {
				statementId: main.statementId,
				value: main.statement,
				canEdit: admin,
				as: 'h1',
				className: 'main-hub__title',
			}),
			m(TitleUndoRedo, { statementId: main.statementId, canEdit: admin }),
			(() => {
				const body = getStatementBody(main);

				return body ? m('.main-hub__description', body) : null;
			})(),
			m('.main-hub__scroll', [
				main.statementSettings?.showQR
					? m(QRShare, {
							url: window.location.href,
							title: main.statement,
						})
					: null,
				m('h2.main-hub__questions-heading', t('mainHub.questionsHeading')),
				admin ? renderCreateSubQuestionForm(mainId) : null,
				subs.length === 0
					? m('.main-hub__empty', t('mainHub.empty'))
					: [
							m(
								'.main-hub__question-list',
								subQuestionReorder.listAttrs(),
								// Each card is rendered with a key (q.statementId). Mithril
								// requires all children of a fragment to either be keyed or
								// unkeyed — so the drop-end zone is rendered as a sibling
								// outside this list, never mixed in.
								subs.map((q: Statement) =>
									m(SubQuestionCard, {
										key: q.statementId,
										question: q,
										mainId,
										admin,
										canNavigate,
										currentIds,
										reorder: subQuestionReorder,
										onDelete: (question: Statement) => {
											pendingDelete = question;
										},
									}),
								),
							),
							admin && subQuestionReorder.isActive()
								? m('.main-hub__question-drop-end', {
										'aria-hidden': 'true',
										...subQuestionReorder.endDropAttrs(currentIds),
									})
								: null,
						],
				m(SummarySection, { statement: main, admin }),
				m(WizColFooter),
			]),
			m(FacilitatorPanel),
			admin && pendingDelete
				? m(DeleteSubQuestionModal, {
						question: pendingDelete,
						onClose: () => {
							pendingDelete = null;
							m.redraw();
						},
					})
				: null,
		]);
	},
};

function renderCreateSubQuestionForm(mainId: string): m.Vnode {
	return m(
		'form.main-hub__create-question',
		{ onsubmit: (e: Event) => handleCreateSubmit(e, mainId) },
		[
			m(
				'label.main-hub__create-question-label',
				{ for: 'main-hub-create-input' },
				t('mainHub.create.label'),
			),
			m('.main-hub__create-question-row', [
				m('input.main-hub__create-question-input', {
					id: 'main-hub-create-input',
					type: 'text',
					value: createInput,
					placeholder: t('mainHub.create.placeholder'),
					disabled: creating,
					maxlength: 200,
					oninput: (e: Event) => {
						createInput = (e.target as HTMLInputElement).value;
						if (createError) createError = null;
					},
				}),
				m(
					'button.btn.btn--primary.btn--small.main-hub__create-question-submit',
					{
						type: 'submit',
						disabled: creating || createInput.trim().length === 0,
						'aria-busy': creating ? 'true' : undefined,
					},
					creating ? t('mainHub.create.busy') : t('mainHub.create.submit'),
				),
			]),
			createError ? m('.main-hub__create-question-error', { role: 'alert' }, createError) : null,
		],
	);
}

async function handleCreateSubmit(e: Event, mainId: string): Promise<void> {
	e.preventDefault();
	if (creating) return;
	const title = createInput.trim();
	if (!title) {
		createError = t('mainHub.create.invalid');
		m.redraw();

		return;
	}
	creating = true;
	createError = null;
	m.redraw();
	try {
		const id = await createSubQuestion(mainId, title);
		if (!id) {
			createError = t('mainHub.create.failed');

			return;
		}
		createInput = '';
	} catch (err) {
		console.error('[MainHub] Create sub-question failed:', err);
		createError = t('mainHub.create.failed');
	} finally {
		creating = false;
		m.redraw();
	}
}
