import m from 'mithril';
import { TeacherBackBar } from './TeacherBackBar';
import type { ClassTable, Statement } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { formatSpeakerTime, tableStepKey, timerLine } from '@/lib/classroom/consoleHelpers';
import type { RosterStudent } from '@/lib/classroom/consoleHelpers';
import { getServerOffset, remainingMs, serverNow } from '@/lib/classroom/serverClock';
import { moveStudent } from './consoleActions';
import { consoleState, isBusy } from './consoleState';
import { answerMark, askMark, type TableMode } from '@/lib/classroom/tableTurnConsole';
import { TableBridgeLines } from './TableBridgeLines';
import { noDeviceForm, proposalsTurnLine, tableModeOf, turnLine } from './TableCard';
import { tableSpeakMs } from '@/lib/classroom/speakTime';
import { getMainStatement } from '@/lib/store';
import { noDeviceButtons, stepButtons, turnButtons } from './tableSheetTurn';
import { targetName } from './dragController';
import { confirmResetTurns } from './consoleConfirms';
import { tableTalkNowKey } from '@/lib/classroom/tableTalkState';
import { noneLeftNow } from '@/lib/classroom/ownQuestions';
import { noteStudentMoved } from './moveHook';
import { actForRowLabel, openActFor } from './actFor/actForState';

/**
 * The table sheet (UX section 5): a 420 px side sheet from the end edge over a
 * dimmed board. Members (a mark says whether they chose a side, never which) and "move to another table" / "remove",
 * the table's current question and turn, "to writing" / "to rating",
 * "+ no device", and "close" (Escape too).
 *
 * "Message" (הודעה) is left out: Join has no messaging primitive to a single
 * student (its chat is per option, not per person).
 */

export interface TableSheetPanelAttrs {
	mainId: string;
	n: number;
	tables: readonly ClassTable[];
	students: readonly RosterStudent[];
	questions: readonly Statement[];
	plenum: boolean;
	tableTalk: boolean;
	onClose: () => void;
	/** The lesson's name: the back bar at the top of the sheet goes up to the console. */
	lessonName: string;
	/** The lesson's class, named on the sheet's bar ('' = no class). */
	lessonClass: string;
	/** The lesson uses a registration (topic, reserved names, lone-person flag). */
	connected?: boolean;
}

let showNoDevice = false;

function memberRow(
	student: RosterStudent | undefined,
	uid: string,
	table: ClassTable,
	tableNumbers: readonly number[],
	mode: TableMode,
): m.Vnode {
	const name = student?.name ?? uid.slice(0, 4);
	const chose = student?.chosen === true;
	const now = serverNow();
	const ask = mode === 'tableTalk' ? askMark(table, uid, now) : '';
	const answer = mode === 'tableTalk' ? answerMark(table, uid, now) : '';

	return m('li.table-sheet__member', { key: uid }, [
		m('span.table-sheet__member-mark', { 'aria-hidden': 'true' }, chose ? '✓' : '○'),
		ask ? m('span.table-sheet__member-turn', { 'aria-hidden': 'true' }, ask) : null,
		m('span.table-sheet__member-name', name),
		m(
			`span.table-sheet__member-side.table-sheet__member-side--${chose ? 'chose' : 'none'}`,
			t(chose ? 'console.side_chose' : 'console.side_none'),
		),
		answer ? m('span.table-sheet__member-turn', { 'aria-hidden': 'true' }, answer) : null,
		turnButtons(table, uid, name, mode, now),
		m(
			'select.table-sheet__select',
			{
				'aria-label': `${t('console.move')}: ${name}`,
				onchange: (e: Event) => {
					const el = e.target as HTMLSelectElement;
					const raw = el.value;
					el.value = '';
					if (raw === '') return;
					noteStudentMoved();
					void moveStudent(consoleState.mainId, uid, Number(raw));
				},
			},
			[
				m('option', { value: '' }, `${t('console.move')} ▾`),
				tableNumbers
					.filter((n) => n !== table.n)
					.map((n) => m('option', { value: String(n) }, targetName(n))),
			],
		),
		m(
			'button.btn.btn--tertiary.table-sheet__remove',
			{
				type: 'button',
				'aria-label': `${t('console.remove')}: ${name}`,
				disabled: consoleState.ended || isBusy(`move:${uid}`),
				onclick: () => void moveStudent(consoleState.mainId, uid, null),
			},
			t('console.remove'),
		),
	]);
}

function currentLine(attrs: TableSheetPanelAttrs, table: ClassTable): m.Children {
	const question = attrs.questions.find((q) => q.statementId === table.questionId);
	const students = new Map(attrs.students.map((s) => [s.uid, s]));
	const totalMs = tableSpeakMs(table, getMainStatement());
	const remaining =
		table.speakerEndsAt === undefined
			? null
			: remainingMs(table.speakerEndsAt, Date.now(), getServerOffset(), { totalMs });
	const timer = timerLine(table, remaining, totalMs);
	const speakerName = (uid: string): string =>
		table.noDeviceMembers.find((member) => member.id === uid)?.name ??
		students.get(uid)?.name ??
		uid.slice(0, 4);

	return [
		m('p.table-sheet__now', [
			m(
				'strong',
				t(
					attrs.tableTalk
						? tableTalkNowKey(table, serverNow(), noneLeftNow(table))
						: tableStepKey(table, attrs.plenum),
				),
			),
			attrs.tableTalk ? ` · ${turnLine(table)}` : null,
			tableModeOf(attrs) === 'proposals' ? ` · ${proposalsTurnLine(table)}` : null,
		]),
		// At Proposals the question is the lesson's, not a pick: "no question yet" would be wrong.
		tableModeOf(attrs) === 'proposals'
			? null
			: m('p.table-sheet__question', question ? question.statement : t('console.no_question_yet')),
		timer.kind === 'running'
			? m(
					'p.table-sheet__timer',
					`${t('turn.answering', { name: speakerName(timer.speakerUid) })} · ${formatSpeakerTime(timer.ms)}`,
				)
			: timer.kind === 'over' && !attrs.tableTalk
				? m('p.table-sheet__timer.table-sheet__timer--over', t('console.time_over'))
				: null,
		attrs.tableTalk && table.askerUid
			? m('p.table-sheet__asker', t('console.asker_line', { name: speakerName(table.askerUid) }))
			: null,
	];
}

export const TableSheetPanel: m.Component<TableSheetPanelAttrs> = {
	oncreate(vnode) {
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === 'Escape') vnode.attrs.onClose();
		};
		window.addEventListener('keydown', onKey);
		(vnode.state as { onKey?: (e: KeyboardEvent) => void }).onKey = onKey;
		(vnode.dom.querySelector('.table-sheet__close') as HTMLElement | null)?.focus();
	},

	onremove(vnode) {
		const onKey = (vnode.state as { onKey?: (e: KeyboardEvent) => void }).onKey;
		if (onKey) window.removeEventListener('keydown', onKey);
		showNoDevice = false;
	},

	view({ attrs }) {
		const table = attrs.tables.find((tb) => tb.n === attrs.n);
		const byUid = new Map(attrs.students.map((s) => [s.uid, s]));
		const tableNumbers = attrs.tables.map((tb) => tb.n);

		return m('div.table-sheet-root', [
			m('button.table-sheet__scrim', {
				type: 'button',
				tabindex: -1,
				'aria-hidden': 'true',
				onclick: attrs.onClose,
			}),
			m(
				'aside.table-sheet',
				{ role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'table-sheet-title' },
				[
					m(TeacherBackBar, {
						href: `/t/${attrs.mainId}`,
						label: attrs.lessonName,
						lessonClass: attrs.lessonClass,
						onActivate: attrs.onClose,
					}),
					m('header.table-sheet__head', [
						m('h2.table-sheet__title#table-sheet-title', t('console.table_n', { n: attrs.n })),
						m(
							'button.btn.btn--secondary.table-sheet__close',
							{ type: 'button', onclick: attrs.onClose },
							t('console.close'),
						),
					]),
					!table
						? m('p.table-sheet__missing', t('console.table_missing'))
						: [
								currentLine(attrs, table),
								m('div.table-sheet__actions', [
									stepButtons(table, tableModeOf(attrs), serverNow()),
									attrs.tableTalk
										? m(
												'button.btn.btn--danger-outline.table-sheet__reset',
												{
													type: 'button',
													'data-testid': 'sheet-reset-turns',
													disabled: isBusy(`reset:turns:${table.n}`),
													onclick: () => confirmResetTurns(attrs.mainId, table.n),
												},
												t('console.reset_turns_table'),
											)
										: null,
								]),
								m(TableBridgeLines, { table, connected: attrs.connected === true }),
								m(
									'h3.table-sheet__section',
									`${t('console.members')} · ${table.memberUids.length + table.noDeviceMembers.length}`,
								),
								m('ul.table-sheet__members', [
									table.memberUids.map((uid) =>
										memberRow(byUid.get(uid), uid, table, tableNumbers, tableModeOf(attrs)),
									),
									table.noDeviceMembers.map((nd) =>
										m('li.table-sheet__member.table-sheet__member--nd', { key: `nd:${nd.id}` }, [
											m('span.table-sheet__member-name', nd.name),
											noDeviceButtons(table, nd.id, nd.name, tableModeOf(attrs), serverNow()),
											actForRowLabel(nd.name)
												? m(
														'button.btn.btn--tertiary.table-sheet__act-for',
														{
															type: 'button',
															'data-testid': 'sheet-act-for',
															onclick: () => {
																openActFor(nd.id);
																attrs.onClose();
															},
														},
														actForRowLabel(nd.name),
													)
												: null,
											m('span.table-sheet__member-side', t('console.no_device')),
										]),
									),
								]),
								showNoDevice
									? noDeviceForm(attrs.mainId, table.n, table.reservedSeats ?? [])
									: m(
											'button.btn.btn--tertiary',
											{
												type: 'button',
												disabled: consoleState.held,
												onclick: () => {
													showNoDevice = true;
												},
											},
											`+ ${t('console.no_device')}`,
										),
							],
				],
			),
		]);
	},
};
