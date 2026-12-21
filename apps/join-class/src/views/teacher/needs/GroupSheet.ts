import m from 'mithril';
import type { ClassNeedsGame, ClassTable } from '@freedi/shared-types';
import '@/styles/needs/groups.scss';
import { classState } from '@/lib/classroom/classState';
import { rosterStudents, unplacedStudents } from '@/lib/classroom/consoleHelpers';
import { t } from '@/lib/i18n';
import { groupName, membersOf } from '@/lib/needs/groups';
import type { GroupMember } from '@/lib/needs/groups';
import { freePen, isChangingGroups, moveToGroup } from './gameActions';

/**
 * One group for the teacher: who sits in it, a move to another group, a student who has none,
 * and a pen whose holder left. It opens over the stage, so it says nothing the class may not
 * read. A native <dialog>: the focus stays in it, Escape closes it and returns the focus.
 */

export interface GroupSheetAttrs {
	game: ClassNeedsGame;
	/** The group's table, or null while the sheet is closed. */
	tableN: number | null;
	onClose: () => void;
}

const titleOf = (table: ClassTable): string =>
	`${groupName(table.nameIndex ?? 0)} · ${t('table.number', { n: table.n })}`;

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

function memberRow(
	member: GroupMember,
	table: ClassTable,
	mainId: string,
	ended: boolean,
): m.Vnode {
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
					others.map((other) => ({ value: other.tableId, label: titleOf(other) })),
					(tableId) => void moveToGroup(mainId, member.uid, tableId),
				),
	]);
}

function contents({ game, onClose }: GroupSheetAttrs, table: ClassTable | undefined): m.Children {
	const ended = game.status === 'ended';
	const students = rosterStudents(classState.roster);
	const waiting = unplacedStudents(students, classState.tables);
	const add = t('needs.sheet.add');

	return [
		m(
			'h2.needs-sheet__title#needs-sheet-title',
			{
				tabindex: -1,
				autofocus: true,
			},
			table ? titleOf(table) : t('needs.sheet.missing'),
		),
		table?.memberUids.length === 1
			? m('p.needs-sheet__note', { role: 'status' }, t('console.table_alone'))
			: null,
		table
			? m(
					'ul.needs-sheet__members',
					membersOf(table, classState.roster).map((member) =>
						memberRow(member, table, game.mainId, ended),
					),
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
		m(
			'button.needs-button.needs-button--primary',
			{ type: 'button', 'data-testid': 'needs-sheet-close', onclick: onClose },
			t('needs.peek.close'),
		),
	];
}

function follow(dom: Element, open: boolean): void {
	const dialog = dom as HTMLDialogElement;
	if (open && !dialog.open) dialog.showModal();
	else if (!open && dialog.open) dialog.close();
}

export const GroupSheet: m.Component<GroupSheetAttrs> = {
	oncreate({ dom, attrs }) {
		follow(dom, attrs.tableN !== null);
	},
	onupdate({ dom, attrs }) {
		follow(dom, attrs.tableN !== null);
	},
	view({ attrs }) {
		const { tableN, onClose } = attrs;

		return m(
			'dialog.needs-sheet',
			{
				'aria-labelledby': 'needs-sheet-title',
				'data-testid': 'needs-sheet',
				oncancel: (event: Event) => {
					event.preventDefault();
					onClose();
				},
				// A press on the dimmed stage around the sheet.
				onclick: (event: Event) => {
					if (event.target === event.currentTarget) onClose();
				},
			},
			tableN === null
				? null
				: m(
						'.needs-sheet__body',
						contents(
							attrs,
							classState.tables.find(({ n }) => n === tableN),
						),
					),
		);
	},
};
