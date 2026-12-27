import m from 'mithril';
import { GROUP_CODE_LENGTH, GROUP_CODE_PATTERN } from '@freedi/shared-types';
import type { ClassNeedsGame, GameGroup, Statement } from '@freedi/shared-types';
import '@/styles/needs/open-groups.scss';
import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { groupPress, pressGroup } from '@/lib/needs/groupPress';
import { groupName, groupOf, membersOf } from '@/lib/needs/groups';
import { qrOf } from '@/lib/needs/qrEncoder';
import { getUserState } from '@/lib/user';
import type { TableRosterWatch } from '../../c2/rosterWatch';
import { NeedsFrame } from '../NeedsFrame';

/**
 * Step 4 where the students open the groups: with no group, open one or type a code; in a
 * group, show its QR and code to the people at the table. Nothing here says who stands where.
 */

export interface OpenGroupsAttrs {
	main: Statement;
	game: ClassNeedsGame;
	roster: TableRosterWatch;
}

interface OpenGroupsState {
	/** The digits typed; kept after a refusal. */
	code: string;
}

export const groupLinkOf = (mainId: string, code: string): string =>
	`${window.location.origin}/m/${mainId}?group=${code}`;

/** Digits of any keyboard the phone offers, as the server reads them. */
export function typedCode(value: string): string {
	return value
		.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 0xf))
		.replace(/\D/g, '')
		.slice(0, GROUP_CODE_LENGTH);
}

function codeForm(mainId: string, state: OpenGroupsState): m.Vnode {
	const joining = groupPress.busy === 'joinGroup';

	return m(
		'form.needs-code-entry',
		{
			onsubmit: (event: Event) => {
				event.preventDefault();
				if (!GROUP_CODE_PATTERN.test(state.code)) return;
				void pressGroup({ action: 'joinGroup', mainId, groupCode: state.code });
			},
		},
		[
			m('label.needs-code-entry__label', { for: 'group-code' }, t('needs.group.type_code')),
			m('.needs-code-entry__row', [
				m('input.needs-code-entry__input#group-code', {
					type: 'text',
					inputmode: 'numeric',
					autocomplete: 'off',
					enterkeyhint: 'go',
					dir: 'ltr',
					maxlength: GROUP_CODE_LENGTH,
					value: state.code,
					'data-testid': 'group-code-input',
					oninput: (event: Event) => {
						state.code = typedCode((event.target as HTMLInputElement).value);
					},
				}),
				m(
					'button.btn.btn--secondary',
					{
						type: 'submit',
						'data-testid': 'group-join',
						disabled: !GROUP_CODE_PATTERN.test(state.code) || groupPress.busy !== null,
					},
					t(joining ? 'needs.late.joining' : 'needs.group.join'),
				),
			]),
		],
	);
}

function noGroup({ main, game }: OpenGroupsAttrs, state: OpenGroupsState): m.Children {
	const mainId = main.statementId;
	const opening = groupPress.busy === 'openGroup';

	return m(
		NeedsFrame,
		{
			game,
			action: m(
				'button.btn.btn--primary',
				{
					type: 'button',
					'data-testid': 'group-open',
					disabled: groupPress.busy !== null,
					onclick: () => void pressGroup({ action: 'openGroup', mainId }),
				},
				t(opening ? 'needs.group.opening' : 'needs.group.open'),
			),
		},
		m('.needs-open', { 'data-testid': 'needs-open' }, [
			m('.needs-panel', [
				m('p.needs-open__state', t('needs.group.none')),
				m('p.needs-open__how', t('needs.group.how')),
				m('p', t('needs.group.scan')),
			]),
			codeForm(mainId, state),
			m('p.needs-open__leftover', t('needs.group.leftover')),
		]),
	);
}

function codeCard(mainId: string, code: string): m.Vnode {
	const svg = qrOf(groupLinkOf(mainId, code));

	return m('.needs-qr', { 'data-testid': 'group-qr' }, [
		m('p.needs-qr__how', t('needs.group.show_code')),
		svg
			? m('.needs-qr__image', { role: 'img', 'aria-label': t('needs.group.qr_aria') }, m.trust(svg))
			: null,
		m('p.needs-qr__label', t('needs.group.code')),
		m('p.needs-qr__digits', { dir: 'ltr', 'data-testid': 'group-code' }, code),
	]);
}

function myGroup({ main, game, roster }: OpenGroupsAttrs, group: GameGroup): m.Children {
	const table = classState.table?.tableId === group.tableId ? classState.table : null;
	const members = membersOf(table, roster.subs, getUserState().user?.uid);
	const count = table ? members.length : group.size;
	const max = game.plan.rules.tableSize;
	const isFull = count >= max;
	// A group that sent its proposal is closed, and so is every other.
	const isClosed = Object.keys(game.sent ?? {}).length > 0;

	return m(
		NeedsFrame,
		{
			game,
			action: isClosed
				? undefined
				: m(
						'button.btn.btn--tertiary',
						{
							type: 'button',
							'data-testid': 'group-leave',
							disabled: groupPress.busy !== null,
							onclick: () => void pressGroup({ action: 'leaveGroup', mainId: main.statementId }),
						},
						t('needs.group.leave'),
					),
		},
		m('section.needs-group', { 'data-testid': 'needs-group' }, [
			m('p.needs-group__title', t('needs.group.mine')),
			m('p.needs-group__name', { role: 'status' }, groupName(group.nameIndex)),
			isClosed || isFull || !table?.groupCode ? null : codeCard(main.statementId, table.groupCode),
			isFull ? m('p.needs-group__full', t('needs.group.is_full')) : null,
			m('p.needs-group__count', { role: 'status' }, t('needs.group.count', { n: count, max })),
			count === 1 ? m('p.needs-group__alone', t('needs.group.alone')) : null,
			roster.ready
				? m(
						'ul.needs-group__members',
						members.map(({ uid, name, isMe }) =>
							m('li.needs-group__member', { key: uid }, [
								m('span', { dir: 'auto' }, name),
								isMe ? ` ${t('table.you')}` : null,
							]),
						),
					)
				: null,
		]),
	);
}

export const OpenGroups: m.Component<OpenGroupsAttrs, OpenGroupsState> = {
	oninit({ state }) {
		state.code = '';
	},
	view({ attrs, state }) {
		const group = groupOf(attrs.game, classState.mySubscription?.tableId);

		return group ? myGroup(attrs, group) : noGroup(attrs, state);
	},
};
