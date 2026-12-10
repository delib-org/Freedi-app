import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import type { StudioProcessResolvedRef } from '@freedi/shared-types';
import { makeProcess, makeStage } from '@/process/__tests__/fixtures';
import StageForm, { type StageFormProps } from '../StageForm';

const mocks = vi.hoisted(() => ({ resolve: vi.fn() }));

vi.mock('@/db/processFunctions', () => ({
	studioProcessResolveRef: mocks.resolve,
}));

function ref(overrides: Partial<StudioProcessResolvedRef>): StudioProcessResolvedRef {
	return {
		kind: 'statement',
		activityId: 'activity-aaaa1',
		title: 'Pool rules',
		tool: 'sign',
		allowed: true,
		...overrides,
	};
}

function renderForm(props: Partial<StageFormProps> = {}) {
	const onSubmit = vi.fn();
	const view = render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-stage-form">
			<StageForm
				mode="create"
				organizationId="org-1"
				process={makeProcess()}
				onSubmit={onSubmit}
				onCancel={vi.fn()}
				{...props}
			/>
		</TranslationProvider>,
	);

	return { onSubmit, ...view };
}

const linkBox = () => screen.getByLabelText('Paste links of existing activities');
const paste = (text: string) => fireEvent.change(linkBox(), { target: { value: text } });
const save = () => screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;

describe('StageForm', () => {
	beforeEach(() => mocks.resolve.mockReset());
	afterEach(cleanup);

	it('needs a name and a tool before it can be saved', () => {
		renderForm();

		expect(save().disabled).toBe(true);
	});

	it('takes the name and the tool from one pasted link', async () => {
		mocks.resolve.mockResolvedValue({ items: [ref({})] });
		const { onSubmit } = renderForm();
		paste('activity-aaaa1');

		await waitFor(() => expect(save().disabled).toBe(false));
		expect((screen.getByLabelText('Stage name') as HTMLInputElement).value).toBe('Pool rules');
		fireEvent.click(save());

		expect(onSubmit).toHaveBeenCalledTimes(1);
		const [submit] = onSubmit.mock.calls[0];
		expect(submit.refs).toEqual([{ kind: 'statement', id: 'activity-aaaa1' }]);
		expect(submit.patch).toMatchObject({ name: 'Pool rules', tools: ['sign'] });
		expect(screen.getByRole('checkbox', { name: /Document/ })).toMatchObject({ checked: true });
	});

	it('links a survey by its survey id, not by the question the answer resolves to', async () => {
		mocks.resolve.mockResolvedValue({
			items: [
				ref({
					kind: 'survey',
					activityId: 'head-question-1',
					title: 'Pool survey',
					tool: 'massConsensus',
				}),
			],
		});
		const { onSubmit } = renderForm();
		paste('survey_1760000000000_standin');

		await waitFor(() => expect(save().disabled).toBe(false));
		fireEvent.click(save());

		const [submit] = onSubmit.mock.calls[0];
		expect(submit.refs).toEqual([{ kind: 'survey', id: 'survey_1760000000000_standin' }]);
	});

	it('links several pasted activities at once', async () => {
		mocks.resolve.mockResolvedValue({
			items: [
				ref({ activityId: 'activity-aaaa1', title: 'One' }),
				ref({ activityId: 'activity-bbbb2', title: 'Two' }),
			],
		});
		const { onSubmit } = renderForm();
		paste('activity-aaaa1 activity-bbbb2');

		fireEvent.change(screen.getByRole('textbox', { name: 'Stage name' }), {
			target: { value: 'Round' },
		});
		await waitFor(() => expect(save().disabled).toBe(false));
		fireEvent.click(save());

		expect(mocks.resolve).toHaveBeenCalledTimes(1);
		expect(onSubmit.mock.calls[0][0].refs).toHaveLength(2);
		expect(screen.getByText('2 activities')).toBeTruthy();
	});

	it('accepts links of different tools: both are ticked, cannot be cleared, and nothing is refused', async () => {
		mocks.resolve.mockResolvedValue({
			items: [
				ref({
					kind: 'tableAssignment',
					activityId: 'table-aaaa1',
					title: 'Sign-up',
					tool: 'tables',
				}),
				ref({ activityId: 'activity-bbbb2', title: 'Live room', tool: 'join' }),
			],
		});
		const { onSubmit } = renderForm();
		paste(
			'https://tables.wizcol.com/host/sessions/table-aaaa1 https://join.wizcol.com/m/activity-bbbb2',
		);

		fireEvent.change(screen.getByRole('textbox', { name: 'Stage name' }), {
			target: { value: 'Round tables' },
		});
		await waitFor(() => expect(save().disabled).toBe(false));
		expect(screen.queryByRole('alert')).toBeNull();
		const tables = screen.getByRole('checkbox', { name: /Table registration/ }) as HTMLInputElement;
		const join = screen.getByRole('checkbox', { name: /Live session · Join/ }) as HTMLInputElement;
		expect([tables.checked, join.checked]).toEqual([true, true]);
		expect([tables.disabled, join.disabled]).toEqual([true, true]);
		fireEvent.click(save());

		const [submit] = onSubmit.mock.calls[0];
		expect(submit.patch.tools).toEqual(expect.arrayContaining(['tables', 'join']));
		expect(submit.refs).toEqual([
			expect.objectContaining({ kind: 'tableAssignment', tool: 'tables' }),
			expect.objectContaining({ kind: 'statement', id: 'activity-bbbb2', tool: 'join' }),
		]);
	});

	it('is a group of checkboxes: any number can be ticked for planning, and cleared again', () => {
		const { onSubmit } = renderForm();
		fireEvent.change(screen.getByRole('textbox', { name: 'Stage name' }), {
			target: { value: 'Round tables' },
		});
		const tables = screen.getByRole('checkbox', { name: /Table registration/ });
		const join = screen.getByRole('checkbox', { name: /Live session · Join/ });
		expect(screen.getByRole('group', { name: 'Tools' })).toBeTruthy();
		expect(screen.queryByRole('radiogroup', { name: 'Tools' })).toBeNull();

		fireEvent.click(tables);
		fireEvent.click(join);
		fireEvent.click(tables);
		expect(save().disabled).toBe(false);
		fireEvent.click(save());

		expect(onSubmit.mock.calls[0][0].patch.tools).toEqual(['join']);
	});

	it('passes the host hint of a pasted link to the lookup and the link', async () => {
		mocks.resolve.mockResolvedValue({ items: [ref({ tool: 'join' })] });
		const { onSubmit } = renderForm();
		paste('https://join.wizcol.com/m/activity-aaaa1');

		await waitFor(() => expect(save().disabled).toBe(false));
		expect(mocks.resolve).toHaveBeenCalledWith({
			organizationId: 'org-1',
			refs: [{ kind: 'statement', id: 'activity-aaaa1', tool: 'join' }],
		});
		fireEvent.click(save());

		expect(onSubmit.mock.calls[0][0].refs).toEqual([
			{ kind: 'statement', id: 'activity-aaaa1', tool: 'join' },
		]);
	});

	it('says why a link is refused and does not add it', async () => {
		mocks.resolve.mockResolvedValue({
			items: [ref({ allowed: false, reason: 'not-in-organization', title: '' })],
		});
		renderForm();
		paste('activity-aaaa1');

		await waitFor(() =>
			expect(screen.getByText(/./, { selector: '.stage-form__found-title' })).toBeTruthy(),
		);
		expect(save().disabled).toBe(true);
	});

	it('pre-ticks the stage before as the source', () => {
		const process = makeProcess({
			stages: [
				makeStage({ stageId: 'st_a', name: 'Collect' }),
				makeStage({ stageId: 'st_b', name: 'Draft' }),
			],
		});
		renderForm({ process });

		expect((screen.getByLabelText(/Draft/) as HTMLInputElement).checked).toBe(true);
		expect((screen.getByLabelText(/Collect/) as HTMLInputElement).checked).toBe(false);
		expect(screen.getByRole('textbox', { name: 'What was done with the material' })).toBeTruthy();
	});

	it('flags a source that is no longer valid when editing', () => {
		const process = makeProcess({
			stages: [
				makeStage({ stageId: 'st_a', name: 'Collect' }),
				makeStage({ stageId: 'st_b', name: 'Draft', sourceStageIds: ['st_c'] }),
				makeStage({ stageId: 'st_c', name: 'Later' }),
			],
		});
		renderForm({ mode: 'edit', process, stage: process.stages[1] });

		expect(screen.getByText('A source of this stage is no longer valid')).toBeTruthy();
	});

	it('offers to move an activity that sits in another stage', () => {
		const { onSubmit } = renderForm({
			mode: 'edit',
			process: makeProcess({ stages: [makeStage({})] }),
			stage: makeStage({}),
			moveOffer: { stageNumber: 2, stageName: 'Vote' },
		});

		expect(screen.getByText('Already in stage 2: Vote')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Move to this stage' }));
		expect(onSubmit).toHaveBeenCalledWith(expect.anything(), { move: true });
	});
});
