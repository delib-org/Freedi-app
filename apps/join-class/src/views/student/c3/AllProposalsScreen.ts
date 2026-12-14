import m from 'mithril';
import {
	CLASS_BATCH_SIZE,
	mayAddProposal,
	proposalLimitOf,
	type Statement,
} from '@freedi/shared-types';
import '@/styles/student-c3.scss';
import '@/styles/student-c3-all-proposals.scss';
import '@/styles/night/c3.scss';
import { StudentFrame } from '@/components/StudentFrame';
import { t } from '@/lib/i18n';
import { getChallengeQuestion } from '@/lib/lesson';
import { initLiveDrafts, teardownLiveDrafts } from '@/lib/liveDrafts';
import { getSubQuestions } from '@/lib/store';
import { classState } from '@/lib/classroom/classState';
import { currentUid } from '@/lib/classroom/c3Data';
import { myProposals } from '@/lib/classroom/c3Logic';
import {
	allProposalsPool,
	boardProgress,
	isBoardDone,
	needsNextBatch,
	serveNextBatch,
	startBoard,
	unservedCount,
	type Board,
	type IsRated,
} from '@/lib/classroom/allProposalsBoard';
import { selectBatch } from '@/lib/classroom/proposalSampler';
import { clearImproveHandler, setImproveHandler } from '@/lib/classroom/replyUi';
import { EstimateSnapshot } from '@/lib/classroom/impactEstimateSnapshot';
import { classmateEstimateSource } from '@/lib/classroom/impactEstimateStore';
import { liveRegionChildren } from './estimateArrival';
import { ErrorLine } from './ErrorLine';
import { FlowFeed } from './FlowFeed';
import { WritePanel } from './WritePanel';
import { arrivalText, boardView, ownCardView } from './allProposalsParts';

export interface AllProposalsScreenAttrs {
	main: Statement;
}

/** The next batch arrives about a second after the last tap of the current one (IA 19.4). */
const ARRIVAL_DELAY_MS = 1000;

class AllProposalsState {
	feed = new FlowFeed();
	board: Board | null = null;
	/** The pool and rating check of the last draw, read when the arrival timer fires. */
	pool: Statement[] = [];
	isRated: IsRated = () => false;
	arrivalTimer: ReturnType<typeof setTimeout> | null = null;
	/** The words of the latest live arrival, for the polite live region. */
	arrival = '';
	error: string | null = null;
	retry: (() => void) | null = null;
	editing = false;
	/** The proposal the box should open on ("Edit" on a pinned card, "improve" from the replies). */
	editRequest: string | null = null;
	liveFor: string | null = null;
	/** The class's estimates, read for a card when its batch is served (never under a finger). */
	estimates = new EstimateSnapshot();
}

function stateOf(vnode: m.Vnode<AllProposalsScreenAttrs>): AllProposalsState {
	return (vnode.state as { self?: AllProposalsState }).self as AllProposalsState;
}

function clearArrival(self: AllProposalsState): void {
	if (self.arrivalTimer) clearTimeout(self.arrivalTimer);
	self.arrivalTimer = null;
}

/** Schedules the next batch once every card on the board is rated; cancels it if that stops being true. */
function syncArrival(self: AllProposalsState): void {
	const board = self.board;
	const due = board !== null && needsNextBatch(board, self.pool, self.isRated);
	if (!due) {
		clearArrival(self);

		return;
	}
	if (self.arrivalTimer) return;
	self.arrivalTimer = setTimeout(() => {
		self.arrivalTimer = null;
		const current = self.board;
		if (!current || !needsNextBatch(current, self.pool, self.isRated)) return;
		const next = serveNextBatch(current, self.pool, (c) => selectBatch(c));
		self.board = next;
		const added =
			next.batches.length > current.batches.length ? next.batches[next.batches.length - 1] : null;
		if (added) self.arrival = arrivalText(added.ids.length);
		m.redraw();
	}, ARRIVAL_DELAY_MS);
}

/** The student asks for another batch now, rated or not; the sampler skips what is already on the board. */
function showMore(self: AllProposalsState): void {
	const current = self.board;
	if (!current) return;
	const next = serveNextBatch(current, self.pool, (c) => selectBatch(c));
	if (next === current) return;
	self.board = next;
	self.arrival = arrivalText(next.batches[next.batches.length - 1].ids.length);
	clearArrival(self);
}

function moreView(self: AllProposalsState, board: Board, pool: readonly Statement[]): m.Children {
	if (pool.length === 0) return null;
	if (unservedCount(board, pool) === 0) {
		return m(
			'p.all-proposals__seen-all',
			{ 'data-testid': 'all-proposals-seen-all' },
			t('allProposals.seen_all'),
		);
	}

	return m(
		'button.btn.btn--secondary.all-proposals__more',
		{ type: 'button', 'data-testid': 'all-proposals-more', onclick: () => showMore(self) },
		t('allProposals.more', { n: CLASS_BATCH_SIZE }),
	);
}

function rateWithRetry(self: AllProposalsState, item: Statement, score: number): void {
	self.error = null;
	self.retry = null;
	self.feed.rate(item, score).catch((error: unknown) => {
		console.error(
			'[C3] rating failed',
			{ operation: 'allProposals.rate', statementId: item.statementId, parentId: item.parentId },
			error,
		);
		self.error = t('rate.failed');
		self.retry = () => rateWithRetry(self, item, score);
		m.redraw();
	});
}

function loadingView(): m.Children {
	return m('.all-proposals__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') }, [
		m('.all-proposals__skeleton-card'),
		m('.all-proposals__skeleton-card'),
	]);
}

/**
 * "כל ההצעות" (IA 19.4): every phone rates the class's proposals, up to six at a
 * time picked by Thompson Sampling. Rated cards stay on the board and can be
 * rated again; when the whole board is rated the next batch arrives by itself,
 * under an "n new proposals" divider. The student's own proposal is pinned on
 * top and stays editable until the Vote opens.
 */
export const AllProposalsScreen: m.ClassComponent<AllProposalsScreenAttrs> = {
	oninit(vnode) {
		(vnode.state as { self?: AllProposalsState }).self = new AllProposalsState();
	},

	onremove(vnode) {
		const self = stateOf(vnode);
		clearImproveHandler(self);
		clearArrival(self);
		self.feed.stop();
		if (self.liveFor) teardownLiveDrafts();
	},

	view(vnode) {
		const self = stateOf(vnode);
		const { main } = vnode.attrs;
		const uid = currentUid();
		const challenge = getChallengeQuestion(getSubQuestions());
		const challengeId = challenge?.statementId ?? null;
		const frame = (children: m.Children): m.Children =>
			m(
				StudentFrame,
				{ headerLine: t('step.allProposals'), instruction: t('allProposals.instruction') },
				children,
			);
		if (!uid) return frame(m('p.rated-list__empty', t('proposal.none_yet')));

		self.feed.sync(main, main.statementId, null, challengeId ? [challengeId] : [], false);
		if (challengeId && challengeId !== self.liveFor) {
			self.liveFor = challengeId;
			initLiveDrafts(challengeId);
		}
		if (!self.feed.optionsLoaded || !self.feed.ratingsLoaded) return frame(loadingView());

		const feed = self.feed;
		const isRated: IsRated = (id) => feed.ratingOf(id) !== undefined;
		const pool = allProposalsPool(feed.options, challengeId, uid);
		self.pool = pool;
		self.isRated = isRated;
		if (!self.board) self.board = startBoard(pool, isRated, (c) => selectBatch(c));
		syncArrival(self);
		self.estimates.sync(
			classmateEstimateSource(),
			self.board.batches.flatMap((batch) => batch.ids),
			'new',
		);

		const table = classState.table;
		const canWrite = !!challenge && !!table && !challenge.statementSettings?.ballot;
		const mine = myProposals(
			feed.options.filter((o) => o.parentId === challengeId),
			uid,
		);
		// "Improve my proposal" from the replies (IA 22.5) opens the pinned card's edit box.
		if (canWrite) {
			setImproveHandler(self, (proposalId) => {
				self.editRequest = proposalId ?? null;
				self.editing = true;
			});
		} else {
			clearImproveHandler(self);
		}
		const progress = boardProgress(pool, isRated);
		const done = isBoardDone(self.board, pool, isRated);

		return frame([
			pool.length > 0
				? m(
						'p.all-proposals__progress',
						{ 'data-testid': 'all-proposals-progress' },
						t('allProposals.progress', { n: progress.rated, m: progress.total }),
					)
				: null,
			m('p.visually-hidden', { 'aria-live': 'polite' }, liveRegionChildren(self.arrival)),
			m(ErrorLine, { message: self.error, onRetry: self.retry ?? undefined }),
			ownCardView({
				mine,
				uid,
				canWrite,
				canAdd: mayAddProposal(proposalLimitOf(main), mine.length),
				editing: self.editing,
				editor:
					self.editing && table
						? m(WritePanel, {
								main,
								table,
								feed,
								uid,
								challenge,
								locked: !canWrite,
								mode: 'any',
								busy: false,
								takeEditRequest: () => {
									const request = self.editRequest;
									self.editRequest = null;

									return request;
								},
							})
						: null,
				onToggleEdit: () => {
					self.editing = !self.editing;
				},
				onEdit: (proposalId) => {
					self.editRequest = proposalId;
					self.editing = true;
				},
			}),
			pool.length === 0
				? m('p.rated-list__empty', { 'data-testid': 'all-proposals-empty' }, t('proposal.none_yet'))
				: boardView({
						board: self.board,
						pool,
						ratingOf: (id) => feed.ratingOf(id),
						onRate: (item, score) => rateWithRetry(self, item, score),
						estimates: self.estimates,
					}),
			done ? null : moreView(self, self.board, pool),
			done
				? m(
						'p.all-proposals__done',
						{ 'data-testid': 'all-proposals-done', role: 'status' },
						t('allProposals.done'),
					)
				: null,
		]);
	},
};
