import m from 'mithril';
import { NEEDS_PART, NEEDS_STEP_KEY } from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsGame, GameGroup } from '@freedi/shared-types';
import '@/styles/needs/check.scss';
import { t } from '@/lib/i18n';
import { partAt, stepAt } from '@/lib/needs/gameState';
import { groupName } from '@/lib/needs/groups';
import { proposalOf } from '@/lib/needs/groupProposals';
import { sentText } from '@/lib/needs/proposalView';
import { stageCounts } from '@/lib/needs/stageCounts';
import { CHECK_STATE, checkStateOf, isUndecided } from '@/lib/needs/teacherCheck';
import type { CheckState } from '@/lib/needs/teacherCheck';
import {
	approveTexts,
	hideLabelKey,
	hideProposal,
	isChangingGroups,
	moveRefusal,
	returnText,
} from './gameActions';
import { membersLine } from './groupMembers';
import { textFacts } from './proposalFacts';

/**
 * The texts that were sent, what needs her first: on the board, where the class may be looking,
 * and on the private page. A state has a sign and words of its own, never a colour alone.
 */

const STATE_MARK: Record<CheckState, { sign: string; labelKey: string }> = {
	look: { sign: '⚑', labelKey: 'needs.review.look' },
	unchecked: { sign: '?', labelKey: 'needs.check.state_unchecked' },
	notYet: { sign: '✎', labelKey: 'needs.sheet.not_proposal' },
	passed: { sign: '•', labelKey: 'needs.check.state_passed' },
	returned: { sign: '↩', labelKey: 'needs.check.state_returned' },
	approved: { sign: '✓', labelKey: 'needs.check.state_approved' },
	hidden: { sign: '–', labelKey: 'needs.stage.hidden' },
};

interface Row {
	group: GameGroup;
	proposal: ClassGroupProposal;
	hash: string;
	state: CheckState;
}

/** While the class rates, the text that lags is first among those in the same state. */
function ratingsOf(game: ClassNeedsGame, { group }: Row): number {
	const byTable = stageCounts.rating?.ratingsByTable;
	if (stepAt(game)?.key !== NEEDS_STEP_KEY.rate) return 0;

	// A large number, not Infinity: two groups without ratings must still compare as equal.
	return byTable?.[group.tableId] ?? Number.MAX_SAFE_INTEGER;
}

function rowsOf(game: ClassNeedsGame): Row[] {
	const rows = game.groups.flatMap((group): Row[] => {
		const proposal = proposalOf(group.tableId);
		const state = proposal ? checkStateOf(proposal) : null;
		if (!proposal?.sent || !state) return [];

		return [{ group, proposal, hash: proposal.sent.hash, state }];
	});

	return rows.sort(
		(a, b) =>
			CHECK_STATE.indexOf(a.state) - CHECK_STATE.indexOf(b.state) ||
			ratingsOf(game, a) - ratingsOf(game, b) ||
			a.group.n - b.group.n,
	);
}

/** Once the class rates again its texts are fixed: nothing to let in or send back. */
function isCheckClosed(game: ClassNeedsGame): boolean {
	const rating = game.plan.steps.findIndex(({ key }) => key === NEEDS_STEP_KEY.rate);

	if (game.status !== 'live' || partAt(game)?.key === NEEDS_PART.rateAgain) return true;

	return rating >= 0 && game.stepIndex > rating;
}

/**
 * On the board: what the AI is not sure of, and what she sent back or hid, is covered until she
 * uncovers it.
 */
const COVERED: readonly CheckState[] = ['look', 'unchecked', 'returned', 'hidden'];

/** On the board the order tells nothing of who wrote what: the class rates without names. */
const byHash = (a: Row, b: Row): number =>
	CHECK_STATE.indexOf(a.state) - CHECK_STATE.indexOf(b.state) || (a.hash < b.hash ? -1 : 1);

interface CheckListState {
	/** Hashes of covered texts she uncovered. */
	uncovered: Set<string>;
	/** Groups whose text changed between her reading and her press. */
	changed: Set<string>;
}

function approve(game: ClassNeedsGame, state: CheckListState, rows: readonly Row[]): void {
	const items = rows.map(({ group, hash }) => ({ tableId: group.tableId, hash }));
	state.changed = new Set();
	void approveTexts(game.mainId, items, (tableIds) => (state.changed = new Set(tableIds)));
}

function button(testId: string, labelKey: string, onclick: () => void): m.Vnode {
	return m(
		'button.needs-button.needs-check__button',
		{ type: 'button', 'data-testid': testId, disabled: isChangingGroups(), onclick },
		t(labelKey),
	);
}

function actions(game: ClassNeedsGame, state: CheckListState, row: Row): m.Children {
	const { group, hash, state: stands } = row;
	const open = !isCheckClosed(game);
	const isHidden = stands === 'hidden';

	return m('.needs-check-list__actions', [
		open && !isHidden && stands !== 'approved'
			? button('check-approve', 'needs.check.approve', () => approve(game, state, [row]))
			: null,
		open && !isHidden && stands !== 'returned'
			? button('check-return', 'needs.check.return', () => {
					void returnText(game.mainId, { tableId: group.tableId, hash });
				})
			: null,
		// Putting back only un-hides: a returned text is returned again, not let in.
		button('check-hide', hideLabelKey(isHidden), () => {
			void hideProposal(game.mainId, group.tableId, !isHidden);
		}),
	]);
}

function textOf(state: CheckListState, row: Row, onBoard: boolean): m.Vnode {
	const { hash, proposal, state: stands } = row;
	if (!onBoard || !COVERED.includes(stands) || state.uncovered.has(hash)) {
		return m('p.needs-check-list__text', { dir: 'auto' }, sentText(proposal));
	}

	return m('p.needs-check-list__covered', [
		t('needs.check.covered'),
		button('check-uncover', 'needs.check.uncover', () => void state.uncovered.add(hash)),
	]);
}

function item(game: ClassNeedsGame, state: CheckListState, row: Row, onBoard: boolean): m.Vnode {
	const { group, state: stands } = row;
	const { sign, labelKey } = STATE_MARK[stands];

	return m(
		'li.needs-check-list__item',
		{ key: group.tableId, 'data-state': stands, 'data-testid': 'check-item' },
		[
			m('p.needs-check-list__state', [
				m('span.needs-check-list__sign', { 'aria-hidden': 'true' }, sign),
				t(labelKey),
			]),
			textOf(state, row, onBoard),
			state.changed.has(group.tableId)
				? m('p.needs-check-list__changed', { role: 'alert' }, t('needs.ours.stale'))
				: null,
			onBoard
				? null
				: [
						m('p.needs-check-list__group', [
							m('strong', groupName(group.nameIndex)),
							membersLine(group),
						]),
						textFacts(game, group.tableId, false),
					],
			actions(game, state, row),
		],
	);
}

export interface CheckListAttrs {
	game: ClassNeedsGame;
	/** On the class's board: no group's name, and doubtful texts are covered. */
	onBoard?: boolean;
}

export const CheckList: m.Component<CheckListAttrs, CheckListState> = {
	oninit({ state }) {
		state.uncovered = new Set();
		state.changed = new Set();
	},
	view({ attrs: { game, onBoard = false }, state }) {
		const rows = onBoard ? rowsOf(game).sort(byHash) : rowsOf(game);
		if (rows.length === 0) return null;
		// Everything she sees and has not decided on; what she sent back stays with its group.
		const undecided = rows.filter((row) => isUndecided(row.state));
		const refused = moveRefusal(game);

		return m(
			`section.needs-texts__need.needs-check-list${onBoard ? '.needs-check-list--board' : ''}`,
			{ 'data-testid': 'check-list' },
			[
				m('.needs-check-list__header', [
					m('h2.needs-texts__heading', t('needs.texts.proposals')),
					undecided.length > 0 && !isCheckClosed(game)
						? button('check-approve-all', 'needs.check.approve_all', () =>
								approve(game, state, undecided),
							)
						: null,
				]),
				refused ? m('p.needs-check-list__changed', { role: 'alert' }, refused) : null,
				m(
					'ul.needs-check-list__items',
					rows.map((row) => item(game, state, row, onBoard)),
				),
			],
		);
	},
};
