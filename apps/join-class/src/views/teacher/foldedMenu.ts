import m from 'mithril';
import { t } from '@/lib/i18n';
import { icon, type ConsoleIconName } from './ConsoleIcon';

/**
 * The "more" menu of a row, a card or a page head: one toggle, and a list of icon and word that
 * opens under it. One menu is open at a time; a press outside or Escape closes it. On a wide
 * lesson row the same list lies open as icon buttons (a container query in the styles decides).
 */

/** The id of what the open menu belongs to. */
let openId: string | null = null;

function onOutsidePress(event: Event): void {
	const target = event.target;
	if (target instanceof Element && target.closest('.lesson-actions--open')) return;
	closeMenu();
	m.redraw();
}

function onEscape(event: KeyboardEvent): void {
	if (event.key !== 'Escape' || openId === null) return;
	const id = openId;
	closeMenu();
	m.redraw.sync();
	document.querySelector<HTMLElement>(`[data-actions-toggle="${id}"]`)?.focus();
}

export function closeMenu(): void {
	if (openId === null) return;
	openId = null;
	document.removeEventListener('pointerdown', onOutsidePress, true);
	document.removeEventListener('keydown', onEscape, true);
}

function toggleMenu(id: string): void {
	const wasOpen = openId === id;
	closeMenu();
	if (wasOpen) return;
	openId = id;
	document.addEventListener('pointerdown', onOutsidePress, true);
	document.addEventListener('keydown', onEscape, true);
}

export interface MenuItem {
	action: string;
	icon: ConsoleIconName;
	label: string;
	/** What the action is done to, for a screen reader. */
	name: string;
	disabled?: boolean;
	busy?: boolean;
	/** Set on an archive button, so focus can come back to it. */
	archiveKey?: string;
	onpick: () => void;
}

function renderItem(item: MenuItem): m.Vnode {
	return m(
		'button.lesson-actions__item',
		{
			key: item.action,
			type: 'button',
			'data-action': item.action,
			'data-archive-key': item.archiveKey,
			'data-tip': item.label,
			disabled: item.disabled,
			'aria-busy': item.busy ? 'true' : undefined,
			'aria-label': t('teacher.row.for', { action: item.label, name: item.name }),
			onclick: () => {
				closeMenu();
				item.onpick();
			},
		},
		[icon(item.icon), m('span.lesson-actions__label', { 'aria-hidden': 'true' }, item.label)],
	);
}

/** `attrs`: the caller's own markers and lifecycle hooks, put on the menu's root. */
export function renderFoldedMenu(
	id: string,
	name: string,
	items: readonly MenuItem[],
	attrs: m.Attributes = {},
): m.Children {
	if (items.length === 0) return null;
	const open = openId === id;
	const more = t('teacher.actions.more');
	const listId = `actions-${id}`;

	return m('.lesson-actions', { class: open ? 'lesson-actions--open' : undefined, ...attrs }, [
		m(
			'button.lesson-actions__toggle',
			{
				type: 'button',
				'data-actions-toggle': id,
				'data-tip': more,
				'aria-label': t('teacher.row.for', { action: more, name }),
				'aria-expanded': open ? 'true' : 'false',
				'aria-controls': listId,
				onclick: () => toggleMenu(id),
			},
			icon('more'),
		),
		m(
			'.lesson-actions__list',
			{ id: listId, role: 'group', 'aria-label': more },
			items.map(renderItem),
		),
	]);
}
