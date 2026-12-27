import m from 'mithril';
import '@/styles/student-c2.scss';
import '@/styles/night/c2.scss';
import { StudentFrame } from '@/components/StudentFrame';
import { VersionLabel } from '@/components/UpdateLine';
import { t } from '@/lib/i18n';
import { isolate } from '@/lib/bidi';
import { isNameTaken } from '@/lib/classroom/api';
import { classState } from '@/lib/classroom/classState';
import { getCustomDisplayName } from '@/lib/store';
import { STUDENT_NAME_MAX_LENGTH, tableAssignmentNameKey } from '@freedi/shared-types';
import { saveMyName } from './saveName';

/**
 * The name form. It is not a step: `StudentStage` puts it in front of ANY step
 * while the student has no name (lib/classroom/nameGate.ts), so nobody reaches the
 * lesson nameless, and again when the teacher asks for a new name. It says why the name is needed and who sees it.
 *
 * A phone that was in an earlier lesson shows its last name filled in ("still Noa?"): one tap
 * goes on, or the student writes another (Trello blAOdcXq).
 */

export interface NameFormState {
	name: string;
	/** The name this phone used last, to be confirmed; '' = none (or the teacher asks a new one). */
	known: string;
	/** Another student of this lesson has the name that was sent. */
	taken: boolean;
	saving: boolean;
	failed: boolean;
}

export async function submitName(state: NameFormState, mainId: string): Promise<void> {
	if (!state.name.trim() || state.saving) return;
	state.saving = true;
	state.failed = false;
	state.taken = false;
	try {
		await saveMyName(mainId, state.name);
	} catch (error) {
		if (isNameTaken(error)) state.taken = true;
		else state.failed = true;
	}
	state.saving = false;
	m.redraw();
}

const hasGroupLink = (): boolean =>
	typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('group');

function instructionOf(state: NameFormState, rename: boolean, invited: boolean): string {
	if (rename) return t('opening.name_prompt_rename');
	if (state.known) return t('opening.name_prompt.confirm', { name: isolate(state.known) });

	return t(invited ? 'opening.name_group' : 'opening.name_prompt');
}

/** The button says "yes" while the field still holds the name the phone remembered. */
function saveLabelOf(state: NameFormState): string {
	if (state.saving) return t('opening.name_saving_short');
	const unchanged =
		!!state.known && tableAssignmentNameKey(state.name) === tableAssignmentNameKey(state.known);

	return t(unchanged ? 'opening.name_confirm' : 'opening.name_save');
}

/** `rename`: the teacher asked for a new name, so the screen says so. */
export function nameForm(state: NameFormState, mainId: string, rename = false): m.Children {
	// Came in through a group's QR (/m/:mid?group=): the name comes first, then the group.
	const invited = !rename && hasGroupLink();

	return m(
		StudentFrame,
		{
			headerLine: '',
			instruction: instructionOf(state, rename, invited),
		},
		[
			m(
				'form.name-entry',
				{
					'data-testid': 'name-gate',
					onsubmit: (e: Event) => {
						e.preventDefault();
						void submitName(state, mainId);
					},
				},
				[
					m('.name-entry__row', [
						m('input.name-entry__input', {
							type: 'text',
							autocomplete: 'off',
							enterkeyhint: 'done',
							maxlength: STUDENT_NAME_MAX_LENGTH,
							value: state.name,
							placeholder: t('opening.name_placeholder'),
							'aria-label': t('opening.name_prompt'),
							oninput: (e: Event) => {
								state.name = (e.target as HTMLInputElement).value;
								state.taken = false;
							},
						}),
						m(
							'button.btn.btn--primary.name-entry__save',
							{
								type: 'submit',
								'data-testid': 'name-save',
								disabled: !state.name.trim() || state.saving,
							},
							saveLabelOf(state),
						),
					]),
					state.taken
						? m('p.name-entry__error', { role: 'alert' }, t('opening.name_in_use'))
						: null,
					m(
						'p.name-entry__hint',
						t(state.known && !rename ? 'opening.name_hint.confirm' : 'opening.name_hint'),
					),
					// A camera opens its own browser: whoever is already in should type the code there.
					invited ? m('p.name-entry__hint', t('opening.name_elsewhere')) : null,
					state.failed
						? m('p.name-entry__error', { role: 'alert' }, t('opening.name_failed'))
						: null,
				],
			),
			m(VersionLabel),
		],
	);
}

export interface NameGateAttrs {
	mainId: string;
}

export const NameGate: m.Component<NameGateAttrs> = {
	oninit(vnode) {
		const state = vnode.state as unknown as NameFormState;
		// A rename starts empty: the teacher wants a different name than the one on file.
		state.known = classState.mySubscription?.renameRequested
			? ''
			: (getCustomDisplayName()?.trim() ?? '');
		state.name = state.known;
		state.taken = false;
		state.saving = false;
		state.failed = false;
	},

	view(vnode) {
		return nameForm(
			vnode.state as unknown as NameFormState,
			vnode.attrs.mainId,
			classState.mySubscription?.renameRequested === true,
		);
	},
};
