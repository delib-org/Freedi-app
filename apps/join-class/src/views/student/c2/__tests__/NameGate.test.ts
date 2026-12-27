import { beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { textOf } from '../../../__tests__/vnodeText';

const saveMyName = vi.fn(async (): Promise<void> => undefined);

vi.mock('../saveName', () => ({ saveMyName }));
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/classroom/classState', () => ({ classState: { mySubscription: null } }));
let deviceName: string | null = null;
vi.mock('@/lib/store', () => ({ getCustomDisplayName: () => deviceName }));
vi.mock('@/lib/classroom/api', () => ({
	isNameTaken: (error: Error) => error.message === 'taken',
}));
vi.mock('@/components/StudentFrame', () => ({
	StudentFrame: { view: (vnode: { children: m.Children }) => vnode.children },
}));

const { nameForm, submitName, NameGate } = await import('../NameGate');
const { classState } = await import('@/lib/classroom/classState');
type State = Parameters<typeof nameForm>[0];

function freshState(name: string): State {
	return { name, known: '', taken: false, saving: false, failed: false };
}

/** Just the parts of a mithril vnode these tests read. */
interface Node<A> {
	attrs: A;
	children: Node<unknown>[];
}

type FormAttrs = { onsubmit: (e: Event) => void };
type ButtonAttrs = { disabled?: boolean; type: string };

/** The form's own vnode: the frame's one child. */
function formOf(state: State): Node<FormAttrs> {
	const frame = nameForm(state, 'main') as unknown as Node<unknown>;

	return frame.children[0] as Node<FormAttrs>;
}

function saveButtonOf(form: Node<FormAttrs>): Node<ButtonAttrs> {
	const row = form.children[0];

	return row.children[1] as Node<ButtonAttrs>;
}

describe('the name form Save button', () => {
	beforeEach(() => {
		saveMyName.mockClear();
		// no DOM here: a redraw has nothing to draw
		m.redraw = (() => undefined) as typeof m.redraw;
	});

	it('is a submit button, disabled while the name is empty or blank', () => {
		for (const name of ['', '   ']) {
			const button = saveButtonOf(formOf(freshState(name)));
			expect(button.attrs.type).toBe('submit');
			expect(button.attrs.disabled).toBe(true);
		}
	});

	it('is enabled once there is a name, and disabled while saving', () => {
		expect(saveButtonOf(formOf(freshState('Dana'))).attrs.disabled).toBe(false);
		const saving = freshState('Dana');
		saving.saving = true;
		expect(saveButtonOf(formOf(saving)).attrs.disabled).toBe(true);
	});

	it('submitting the form (Save or Enter) saves the name', async () => {
		const state = freshState('Dana');
		const preventDefault = vi.fn();
		formOf(state).attrs.onsubmit({ preventDefault } as unknown as Event);
		await vi.waitFor(() => expect(saveMyName).toHaveBeenCalledWith('main', 'Dana'));
		expect(preventDefault).toHaveBeenCalled();
	});

	it('does not save an empty name', () => {
		formOf(freshState('  ')).attrs.onsubmit({
			preventDefault: () => undefined,
		} as unknown as Event);
		expect(saveMyName).not.toHaveBeenCalled();
	});
});

describe('the name form wording', () => {
	it('asks plainly, and says so when the teacher asked for a new name', () => {
		const ask = nameForm(freshState(''), 'main') as unknown as { attrs: { instruction: string } };
		const again = nameForm(freshState(''), 'main', true) as unknown as {
			attrs: { instruction: string };
		};
		expect(ask.attrs.instruction).toBe('opening.name_prompt');
		expect(again.attrs.instruction).toBe('opening.name_prompt_rename');
	});
});

function textOfForm(state: State): string {
	return textOf(nameForm(state, 'main') as unknown as m.Children);
}

function opened(): State {
	const state = {} as State;
	(NameGate.oninit as unknown as (v: m.Vnode) => void)({
		state,
		attrs: { mainId: 'main' },
	} as unknown as m.Vnode);

	return state;
}

/** Trello blAOdcXq: the last name of this phone is confirmed, not copied. */
describe('the name form in a new lesson', () => {
	beforeEach(() => {
		saveMyName.mockClear();
		deviceName = null;
		Object.assign(classState, { mySubscription: null });
		m.redraw = (() => undefined) as typeof m.redraw;
	});

	it('shows the last name of this phone, filled in, and asks whether it is still right', () => {
		deviceName = 'Noa';
		const state = opened();
		expect(state.name).toBe('Noa');
		const frame = nameForm(state, 'main') as unknown as { attrs: { instruction: string } };
		expect(frame.attrs.instruction).toBe('opening.name_prompt.confirm');
		expect(textOfForm(state)).toContain('opening.name_confirm');
		state.name = 'Gil';
		expect(textOfForm(state)).toContain('opening.name_save');
	});

	it('one submit of the filled-in name saves it', async () => {
		deviceName = 'Noa';
		await submitName(opened(), 'main');
		expect(saveMyName).toHaveBeenCalledWith('main', 'Noa');
	});

	it('starts empty when the teacher asked for a new name', () => {
		deviceName = 'Noa';
		Object.assign(classState, { mySubscription: { renameRequested: true } });
		const state = opened();
		expect([state.name, state.known]).toEqual(['', '']);
	});

	it('says a taken name is taken, without calling it a failure', async () => {
		saveMyName.mockRejectedValueOnce(new Error('taken'));
		const state = freshState('Noa');
		await submitName(state, 'main');
		expect([state.taken, state.failed, state.saving]).toEqual([true, false, false]);
		expect(textOfForm(state)).toContain('opening.name_in_use');
	});

	it('keeps the ordinary failure line for anything else', async () => {
		saveMyName.mockRejectedValueOnce(new Error('offline'));
		const state = freshState('Noa');
		await submitName(state, 'main');
		expect([state.taken, state.failed]).toEqual([false, true]);
	});
});
