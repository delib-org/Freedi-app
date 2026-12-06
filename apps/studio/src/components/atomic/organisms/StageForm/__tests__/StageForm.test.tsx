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
		expect(submit.patch).toMatchObject({ name: 'Pool rules', tool: 'sign' });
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

	it('refuses links of different tools and names the odd one', async () => {
		mocks.resolve.mockResolvedValue({
			items: [
				ref({ activityId: 'activity-aaaa1', title: 'One' }),
				ref({ activityId: 'activity-bbbb2', title: 'Live room', tool: 'join' }),
			],
		});
		const { onSubmit } = renderForm();
		paste('activity-aaaa1 activity-bbbb2');

		await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
		expect(screen.getByRole('alert').textContent).toContain('Live room');
		expect(save().disabled).toBe(true);
		fireEvent.click(save());
		expect(onSubmit).not.toHaveBeenCalled();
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
