import m from 'mithril';
import { NEEDS_GAME_STATUS, STUDENT_NAME_MAX_LENGTH } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import '@/styles/needs/my-name.scss';
import { isNameTaken } from '@/lib/classroom/api';
import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { saveMyName } from '../c2/saveName';

/**
 * The student's name on their badge. While the game runs, a press opens a small card where
 * they fix it. The screen behind stays as it is, so nothing typed there is lost.
 */

export interface MyNameAttrs {
	game: ClassNeedsGame | null;
	name: string;
}

interface MyNameState {
	open: boolean;
	draft: string;
	saving: boolean;
	/** i18n key of why the name was not saved. */
	error: string | null;
}

const TITLE_ID = 'my-name-title';

/** The server renames only who has a name on the lesson, while the game runs. */
function mayFix(game: ClassNeedsGame | null): game is ClassNeedsGame {
	if (!game || game.status === NEEDS_GAME_STATUS.ended) return false;

	return Boolean(classState.mySubscription?.user?.displayName?.trim());
}

async function save(state: MyNameState, mainId: string): Promise<void> {
	if (!state.draft.trim() || state.saving) return;
	state.saving = true;
	state.error = null;
	try {
		await saveMyName(mainId, state.draft, { change: true });
		state.open = false;
	} catch (error) {
		state.error = isNameTaken(error) ? 'opening.name_in_use' : 'opening.name_failed';
	}
	state.saving = false;
	m.redraw();
}

function follow(dom: Element, open: boolean): void {
	const dialog = dom as HTMLDialogElement;
	// (jsdom has no modal dialogs: the attribute says the same to a test)
	if (open && !dialog.open) dialog.showModal?.();
	else if (!open && dialog.open) dialog.close?.();
}

function card(state: MyNameState, mainId: string): m.Children {
	return m(
		'form.my-name__form',
		{
			onsubmit: (event: Event) => {
				event.preventDefault();
				void save(state, mainId);
			},
		},
		[
			m('h2.my-name__title', { id: TITLE_ID }, t('needs.name.fix')),
			m('input.my-name__input', {
				type: 'text',
				autocomplete: 'off',
				enterkeyhint: 'done',
				dir: 'auto',
				maxlength: STUDENT_NAME_MAX_LENGTH,
				value: state.draft,
				'aria-labelledby': TITLE_ID,
				oninput: (event: Event) => {
					state.draft = (event.target as HTMLInputElement).value;
					state.error = null;
				},
			}),
			state.error ? m('p.my-name__error', { role: 'alert' }, t(state.error)) : null,
			m('.my-name__actions', [
				m(
					'button.btn.btn--primary',
					{
						type: 'submit',
						'data-testid': 'my-name-save',
						disabled: !state.draft.trim() || state.saving,
					},
					t(state.saving ? 'opening.name_saving_short' : 'opening.name_save'),
				),
				m(
					'button.btn.btn--secondary',
					{ type: 'button', onclick: () => (state.open = false) },
					t('common.cancel'),
				),
			]),
		],
	);
}

export const MyName: m.Component<MyNameAttrs, MyNameState> = {
	oninit({ state }) {
		Object.assign(state, { open: false, draft: '', saving: false, error: null });
	},
	view({ attrs: { game, name }, state }) {
		if (!mayFix(game)) return m('span.needs-badge__name', { dir: 'auto' }, name);

		return [
			m(
				'button.needs-badge__name.my-name',
				{
					type: 'button',
					dir: 'auto',
					'data-testid': 'my-name',
					title: t('needs.name.fix'),
					'aria-label': `${name}. ${t('needs.name.fix')}`,
					'aria-haspopup': 'dialog',
					onclick: () => Object.assign(state, { open: true, draft: name, error: null }),
				},
				name,
			),
			m(
				'dialog.my-name__card',
				{
					'aria-labelledby': TITLE_ID,
					'data-testid': 'my-name-card',
					oncreate: ({ dom }: m.VnodeDOM) => follow(dom, state.open),
					onupdate: ({ dom }: m.VnodeDOM) => follow(dom, state.open),
					oncancel: (event: Event) => {
						event.preventDefault();
						state.open = false;
					},
				},
				state.open ? card(state, game.mainId) : null,
			),
		];
	},
};
