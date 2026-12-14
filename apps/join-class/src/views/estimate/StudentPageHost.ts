import m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { lessonStepOf } from '@/lib/lesson';
import { lessonStatusOfMain } from '@/lib/lessonCore';
import { getUserState } from '@/lib/user';
import type { Unsubscribe } from '@/lib/firebase';
import { subscribeClassOptions } from '@/lib/classroom/classOptionsStore';
import { lessonPath } from '@/lib/classroom/estimateRoutes';
import type { StudentPage } from '@/lib/classroom/estimateRoutes';
import { studentAudienceOf, studentEstimateAccess } from '@/lib/classroom/impactEstimate';
import type { PageAccess } from '@/lib/classroom/impactEstimate';
import {
	estimateFor,
	estimateSettings,
	studentEstimatesLoaded,
} from '@/lib/classroom/impactEstimateStore';
import { stageGateOf } from '@/views/student/StudentStage';
import type { EstimatePageAttrs } from './EstimatePage';
import type { ModelPageAttrs } from './ModelPage';
import { lazyPage } from './lazyPage';

/**
 * A student's estimate page, drawn OVER the lesson (MainHub keeps the stage
 * mounted under it, so coming back finds the same cards in the same place).
 * This host is the page's guard (IA 7.3): a viewer who may not see the line is
 * sent to the lesson's normal door with no message, and when the teacher moves
 * the lesson to another step the page returns to the lesson by itself, as every
 * phone follows the lesson's step.
 */

export interface StudentPageHostAttrs {
	main: Statement;
	page: StudentPage;
}

function pageFallback(): m.Children {
	return m('main.estimate-page', { 'aria-busy': 'true', 'aria-label': t('estimate.page.loading') });
}

const LazyEstimatePage = lazyPage<EstimatePageAttrs>(
	'explanation',
	() => import('./EstimatePage').then((mod) => mod.EstimatePage),
	pageFallback,
);

const LazyModelPage = lazyPage<ModelPageAttrs>(
	'model',
	() => import('./ModelPage').then((mod) => mod.ModelPage),
	pageFallback,
);

/** Where the lesson stands: a change of step (or a pause, or the end) pulls the reader back. */
export function lessonPositionOf(main: Statement): string {
	const step = lessonStepOf(main.statementSettings?.lessonPlan);

	return `${lessonStatusOfMain(main)}:${step.key}`;
}

/** Only a student inside a running lesson reads a page; anyone else gets the lesson's door. */
export function isLessonMember(main: Statement): boolean {
	const status = lessonStatusOfMain(main);

	return status !== 'paused' && status !== 'ended' && stageGateOf(main) === 'none';
}

class HostState {
	/** The lesson's position when the page was opened. */
	enteredAt = '';
	options: Statement[] | null = null;
	stopOptions: Unsubscribe | null = null;
	/** The page must close: the redirect is sent once, after the draw. */
	leave = false;
	left = false;
}

function stateOf(vnode: m.Vnode<StudentPageHostAttrs>): HostState {
	return (vnode.state as { self?: HostState }).self as HostState;
}

function leaveIfAsked(vnode: m.Vnode<StudentPageHostAttrs>): void {
	const self = stateOf(vnode);
	if (!self.leave || self.left) return;
	self.left = true;
	m.route.set(lessonPath(vnode.attrs.main.statementId), undefined, { replace: true });
}

function estimateAccess(self: HostState, main: Statement, proposalId: string): PageAccess {
	const proposal = self.options?.find((option) => option.statementId === proposalId) ?? null;

	return studentEstimateAccess({
		member: isLessonMember(main),
		settings: estimateSettings(),
		uid: getUserState().user?.uid ?? null,
		proposal: proposal
			? {
					creatorId: proposal.creatorId,
					text: proposal.statement,
					hidden: proposal.hide === true,
				}
			: null,
		proposalsLoaded: self.options !== null,
		estimate: estimateFor(proposalId),
		estimatesLoaded: studentEstimatesLoaded(),
	});
}

function estimatePage(self: HostState, main: Statement, proposalId: string): m.Children {
	const access = estimateAccess(self, main, proposalId);
	if (access === 'redirect') {
		self.leave = true;

		return pageFallback();
	}
	const proposal = self.options?.find((option) => option.statementId === proposalId);
	const uid = getUserState().user?.uid ?? null;

	return m(LazyEstimatePage, {
		surface: 'm',
		mid: main.statementId,
		proposalId,
		state: access === 'page' ? 'ready' : access,
		estimate: access === 'page' ? (estimateFor(proposalId) ?? undefined) : undefined,
		proposalText: proposal?.statement,
		audience: proposal ? studentAudienceOf(proposal.creatorId, uid) : 'classmate',
	});
}

export const StudentPageHost: m.Component<StudentPageHostAttrs> = {
	oninit(vnode) {
		const self = new HostState();
		(vnode.state as { self?: HostState }).self = self;
		self.enteredAt = lessonPositionOf(vnode.attrs.main);
		if (vnode.attrs.page.kind !== 'estimate') return;
		// The proposal's words (the estimate belongs to them) come from the lesson's shared options.
		self.stopOptions = subscribeClassOptions(
			vnode.attrs.main.statementId,
			(options) => {
				self.options = options;
				m.redraw();
			},
			(error) => {
				console.error('[estimate] the proposals could not be read', {
					operation: 'studentPageHost.options',
					mainId: vnode.attrs.main.statementId,
					error,
				});
			},
		);
	},

	oncreate: leaveIfAsked,

	onupdate: leaveIfAsked,

	onremove(vnode) {
		stateOf(vnode).stopOptions?.();
	},

	view(vnode) {
		const self = stateOf(vnode);
		const { main, page } = vnode.attrs;
		if (lessonPositionOf(main) !== self.enteredAt || !isLessonMember(main)) {
			self.leave = true;

			return pageFallback();
		}
		if (page.kind === 'estimate') return estimatePage(self, main, page.proposalId);

		return m(LazyModelPage, {
			surface: 'm',
			mid: main.statementId,
			packId: page.packId,
			cardId: page.cardId,
			from: page.from,
		});
	},
};
