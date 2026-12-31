import m from 'mithril';
import { isReturned } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable } from '@freedi/shared-types';
import '@/styles/needs/groups.scss';
import { classState } from '@/lib/classroom/classState';
import { rosterStudents, unplacedStudents } from '@/lib/classroom/consoleHelpers';
import { t } from '@/lib/i18n';
import { teacherChecks } from '@/lib/needs/teacherCheck';
import { groupName, membersOf, showsGroupNumber } from '@/lib/needs/groups';
import type { GroupMember } from '@/lib/needs/groups';
import { proposalOf } from '@/lib/needs/groupProposals';
import { proposalFacts } from './proposalFacts';
import { Sheet, sheetClose, sheetTitle } from './Sheet';
import { hideQuestionButton, questionLine } from './groupQuestion';
import { freePen, hideLabelKey, hideProposal, isChangingGroups, moveToGroup } from './gameActions';

/**
 * One group for the teacher: who sits in it, a move to another group, a student who has none,
 * and a pen whose holder left. It opens over the stage, so it says nothing the class may not
 * read.
 */

const TITLE_ID = 'needs-sheet-title';

export interface GroupSheetAttrs {
	game: ClassNeedsGame;
	/** The group's table, or null while the sheet is closed. */
	tableN: number | null;
	onClose: () => void;
}

function titleOf(game: ClassNeedsGame, table: ClassTable): string {
	const place = showsGroupNumber(game) ? ` · ${t('table.number', { n: table.n })}` : '';

	return `${groupName(table.nameIndex ?? 0)}${place}`;
}

interface Choice {
	value: string;
	label: string;
}

/** A list that acts on a choice and goes back to its first line. */
function pickList(label: string, first: string, choices: Choice[], pick: (value: string) => void) {
	return m(
		'select.needs-sheet__select',
		{
			'aria-label': label,
			disabled: isChangingGroups(),
			onchange: (event: Event) => {
				const list = event.target as HTMLSelectElement;
				const { value } = list;
				list.value = '';
				if (value) pick(value);
			},
		},
		[
			m('option', { value: '' }, first),
			choices.map(({ value, label: text }) => m('option', { value }, text)),
		],
	);
}

function memberRow(member: GroupMember, table: ClassTable, game: ClassNeedsGame): m.Vnode {
	const { mainId } = game;
	const ended = game.status === 'ended';
	const others = classState.tables.filter(({ n }) => n !== table.n);
	const writes = table.writerUid === member.uid;
	const move = t('needs.sheet.move');

	return m('li.needs-sheet__member', { key: member.uid }, [
		m('span.needs-sheet__name', m('bdi', member.name)),
		writes && !ended
			? m(
					'button.needs-button',
					{
						type: 'button',
						disabled: isChangingGroups(),
						onclick: () => void freePen(mainId, table.tableId),
					},
					t('needs.sheet.free_pen'),
				)
			: null,
		ended || others.length === 0
			? null
			: pickList(
					`${move}: ${member.name}`,
					move,
					others.map((other) => ({ value: other.tableId, label: titleOf(game, other) })),
					(tableId) => void moveToGroup(mainId, member.uid, tableId),
				),
	]);
}

/** The text itself is on "what they wrote": the class may see this sheet. */
export function hideButton(game: ClassNeedsGame, { tableId }: Pick<ClassTable, 'tableId'>) {
	const { mainId } = game;
	const proposal = proposalOf(tableId);
	if (!proposal?.sent) return null;
	const checks = teacherChecks(game);
	const back = isReturned(proposal);
	// Without her check, "show" also beats the entry check's answer. With it, "show" only
	// un-hides, so a returned text is not offered as that: she approves it on her private page.
	if (checks && back && proposal.hiddenAt !== undefined) return null;
	const isHidden = proposal.hiddenAt !== undefined || (!checks && back);

	return m(
		'button.needs-button',
		{
			type: 'button',
			'data-testid': 'hide-proposal',
			disabled: isChangingGroups(),
			onclick: () => void hideProposal(mainId, tableId, !isHidden),
		},
		t(hideLabelKey(isHidden)),
	);
}

/** What the group talks about: the same words as on its card, so nothing a student wrote. */
function questionRow(game: ClassNeedsGame, table: ClassTable): m.Children {
	const line = questionLine(game, table);
	if (!line) return null;

	return m('p.needs-sheet__question', { 'data-testid': 'sheet-question' }, [
		m('strong', `${t('turn.question_label')}: `),
		m('span', { dir: 'auto' }, line),
	]);
}

function contents({ game, onClose }: GroupSheetAttrs, table: ClassTable | undefined): m.Children {
	const ended = game.status === 'ended';
	const students = rosterStudents(classState.roster);
	const waiting = unplacedStudents(students, classState.tables);
	const add = t('needs.sheet.add');

	return [
		sheetTitle(TITLE_ID, table ? titleOf(game, table) : t('needs.sheet.missing')),
		table?.memberUids.length === 1
			? m('p.needs-sheet__note', { role: 'status' }, t('console.table_alone'))
			: null,
		table
			? m(
					'ul.needs-sheet__members',
					membersOf(table, classState.roster).map((member) => memberRow(member, table, game)),
				)
			: null,
		table && !ended && waiting.length > 0
			? pickList(
					add,
					add,
					waiting.map(({ uid, name }) => ({ value: uid, label: name })),
					(uid) => void moveToGroup(game.mainId, uid, table.tableId),
				)
			: null,
		table ? questionRow(game, table) : null,
		table && !ended ? hideQuestionButton(game, table) : null,
		table ? proposalFacts(game, table.tableId) : null,
		table && !ended ? hideButton(game, table) : null,
		sheetClose(onClose),
	];
}

export const GroupSheet: m.Component<GroupSheetAttrs> = {
	view({ attrs }) {
		const { tableN, onClose } = attrs;

		return m(
			Sheet,
			{ open: tableN !== null, titleId: TITLE_ID, testId: 'needs-sheet', onClose },
			tableN === null
				? null
				: contents(
						attrs,
						classState.tables.find(({ n }) => n === tableN),
					),
		);
	},
};
