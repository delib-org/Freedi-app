import m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import '@/styles/console-side-question.scss';
import { t } from '@/lib/i18n';
import { SIDE_QUESTION_MAX_LENGTH, sideQuestionOf } from '@/lib/classroom/classSettings';
import { act, isBusy } from './consoleState';
import { iconLabel } from './ConsoleIcon';
import { saveLessonDetails } from './planApi';

/**
 * The side question on the console at "Choosing a side" (docs/ia/join-class-lesson-settings.md,
 * row 5): the question as the title, exactly as the students and the projector show it, and one
 * button to write or change it in place. Saved on the lesson, so every screen changes at once.
 * Empty goes back to the usual question.
 */

export interface SideQuestionPanelAttrs {
	main: Statement;
}

interface PanelState {
	/** The text being written; null while the question is only shown. */
	draft: string | null;
	/** After the form closes, focus returns to the button that opened it. */
	refocus: boolean;
}

const SAVE_KEY = 'side-question';

function savedQuestion(main: Statement): string {
	return main.statementSettings?.sideQuestion?.trim() ?? '';
}

function close(state: PanelState): void {
	state.draft = null;
	state.refocus = true;
}

async function save(state: PanelState, main: Statement): Promise<void> {
	const sideQuestion = (state.draft ?? '').trim().slice(0, SIDE_QUESTION_MAX_LENGTH);
	if (sideQuestion !== savedQuestion(main)) {
		const saved = await act(SAVE_KEY, 'save side question', () =>
			saveLessonDetails(main.statementId, { sideQuestion }),
		);
		// the console shows why it failed; what the teacher wrote stays in the field
		if (!saved) return;
	}
	close(state);
	m.redraw();
}

function form(state: PanelState, main: Statement): m.Vnode {
	const busy = isBusy(SAVE_KEY);

	return m(
		'form.side-question__form',
		{
			onsubmit: (e: Event) => {
				e.preventDefault();
				void save(state, main);
			},
			onkeydown: (e: KeyboardEvent) => {
				if (e.key !== 'Escape' || busy) return;
				e.stopPropagation();
				close(state);
			},
		},
		[
			m('label.side-question__label', { for: 'side-question-input' }, [
				t('plan.details.side_question'),
			]),
			m('input.side-question__input', {
				id: 'side-question-input',
				type: 'text',
				// empty: the page's own direction, so the example sits where the words will
				dir: state.draft ? 'auto' : undefined,
				value: state.draft ?? '',
				maxlength: SIDE_QUESTION_MAX_LENGTH,
				placeholder: t('side.title'),
				disabled: busy,
				'aria-describedby': 'side-question-help',
				oncreate: (vnode: m.VnodeDOM) => (vnode.dom as HTMLInputElement).focus(),
				oninput: (e: Event) => {
					state.draft = (e.target as HTMLInputElement).value;
				},
			}),
			m('p.side-question__help', { id: 'side-question-help' }, [
				t('plan.details.side_question_help'),
			]),
			m('.side-question__actions', [
				m(
					'button.btn.btn--primary.btn--small',
					{ type: 'submit', disabled: busy, 'aria-busy': busy ? 'true' : undefined },
					t('console.side_question.save'),
				),
				m(
					'button.btn.btn--tertiary.btn--small',
					{ type: 'button', disabled: busy, onclick: () => close(state) },
					t('common.cancel'),
				),
			]),
		],
	);
}

function shown(state: PanelState, main: Statement): m.Children {
	const own = savedQuestion(main);

	return m('.side-question__head', [
		m('h2.side-question__title', { dir: 'auto' }, sideQuestionOf(main)),
		m(
			'button.btn.btn--secondary.btn--small.btn--icon.side-question__edit',
			{
				type: 'button',
				'data-testid': 'side-question-edit',
				oncreate: (vnode: m.VnodeDOM) => {
					if (!state.refocus) return;
					state.refocus = false;
					(vnode.dom as HTMLElement).focus();
				},
				onclick: () => {
					state.draft = own;
				},
			},
			iconLabel('pencil', t(own ? 'console.side_question.change' : 'console.side_question.write')),
		),
	]);
}

export const SideQuestionPanel: m.Component<SideQuestionPanelAttrs> = {
	oninit(vnode) {
		const state = vnode.state as unknown as PanelState;
		state.draft = null;
		state.refocus = false;
	},

	view(vnode) {
		const state = vnode.state as unknown as PanelState;
		const { main } = vnode.attrs;

		return m(
			'section.side-question',
			{ 'data-testid': 'side-question', 'aria-label': t('plan.details.side_question') },
			state.draft === null ? shown(state, main) : form(state, main),
		);
	},
};
