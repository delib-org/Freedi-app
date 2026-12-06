import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import { makeProcess, makeStage } from '@/process/__tests__/fixtures';
import StageStep from '../StageStep';

const mocks = vi.hoisted(() => ({
	save: vi.fn(),
	link: vi.fn(),
	resolve: vi.fn(),
}));

vi.mock('@/db/processFunctions', () => ({
	studioProcessStageSave: mocks.save,
	studioProcessLinkActivity: mocks.link,
	studioProcessResolveRef: mocks.resolve,
}));

const linkError = (code: string, details: Record<string, unknown>) =>
	Object.assign(new Error(code), { code: `functions/${code}`, details });

function renderStep(overrides: Partial<Parameters<typeof StageStep>[0]> = {}) {
	const onSaved = vi.fn();
	const onClose = vi.fn();
	const process = makeProcess({
		stages: [makeStage({ stageId: 'st_a', name: 'Collect' })],
	});
	render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-stage-step">
			<StageStep
				mode="create"
				organizationId="org-1"
				process={process}
				onSaved={onSaved}
				onClose={onClose}
				{...overrides}
			/>
		</TranslationProvider>,
	);

	return { onSaved, onClose };
}

async function pasteOneLink() {
	fireEvent.change(screen.getByLabelText('Paste links of existing activities'), {
		target: { value: 'activity-aaaa1' },
	});
	await waitFor(() =>
		expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(
			false,
		),
	);
}

const clickSave = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('StageStep', () => {
	beforeEach(() => {
		mocks.save.mockReset().mockResolvedValue({});
		mocks.link.mockReset().mockResolvedValue({});
		mocks.resolve.mockReset().mockResolvedValue({
			items: [
				{
					kind: 'statement',
					activityId: 'activity-aaaa1',
					title: 'Rules',
					tool: 'sign',
					allowed: true,
				},
			],
		});
	});
	afterEach(cleanup);

	it('saves, then links, with the same stage id', async () => {
		const { onSaved } = renderStep();
		await pasteOneLink();
		clickSave();

		await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
		const savedId = mocks.save.mock.calls[0][0].stageId;
		expect(mocks.link.mock.calls[0][0]).toMatchObject({
			stageId: savedId,
			refs: [{ kind: 'statement', id: 'activity-aaaa1' }],
		});
		expect(onSaved).toHaveBeenCalledWith(savedId, 1);
	});

	it('says the stage was saved when only the links fail, and a retry only links again', async () => {
		mocks.link.mockRejectedValueOnce(new Error('network'));
		const { onSaved, onClose } = renderStep();
		await pasteOneLink();
		clickSave();

		await screen.findByText('The stage was saved, but the links were not added.');
		expect(onSaved).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();

		clickSave();
		await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
		expect(mocks.save).toHaveBeenCalledTimes(1);
		expect(mocks.link).toHaveBeenCalledTimes(2);
		expect(mocks.link.mock.calls[1][0].stageId).toBe(mocks.save.mock.calls[0][0].stageId);
	});

	it('says a refused link in its own words, not as a failed save', async () => {
		mocks.link.mockRejectedValueOnce(linkError('failed-precondition', { reason: 'wrong-tool' }));
		renderStep();
		await pasteOneLink();
		clickSave();

		await screen.findByText('This link is of another tool than the stage.');
		expect(screen.queryByText('Could not save the stage. Please try again.')).toBeNull();
	});

	it('offers to move an activity from another stage and re-calls the link with move', async () => {
		mocks.link.mockRejectedValueOnce(
			linkError('already-exists', { stageId: 'st_a', activityId: 'activity-aaaa1' }),
		);
		const { onSaved } = renderStep();
		await pasteOneLink();
		clickSave();

		await screen.findByText('Already in stage 1: Collect');
		fireEvent.click(screen.getByRole('button', { name: 'Move to this stage' }));

		await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
		expect(mocks.save).toHaveBeenCalledTimes(1);
		expect(mocks.link.mock.calls[1][0]).toMatchObject({ move: true });
		expect(mocks.link.mock.calls[1][0].stageId).toBe(mocks.save.mock.calls[0][0].stageId);
	});

	it('says the stage could not be saved when the save itself fails', async () => {
		mocks.save.mockRejectedValueOnce(new Error('boom'));
		renderStep();
		await pasteOneLink();
		clickSave();

		await screen.findByText('Could not save the stage. Please try again.');
		expect(mocks.link).not.toHaveBeenCalled();
	});
});
