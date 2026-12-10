import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import type { StudioProcess } from '@freedi/shared-types';
import { activityView, makeProcess, makeStage, statementRef } from './fixtures';

const useStageActivities = vi.fn();
const useOrg = vi.fn();
const showUndo = vi.fn();
const stageSave = vi.fn();
const stageRemove = vi.fn();
const linkActivity = vi.fn();
const unlinkActivity = vi.fn();
const processUpdate = vi.fn();

vi.mock('@/db/process', () => ({
	useStageActivities: (...args: unknown[]) => useStageActivities(...args),
}));
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@/db/orgActivities', () => ({
	useOrgActivity: () => ({ data: null, loading: false, error: null }),
}));
vi.mock('../LinkActivityStep', () => ({ default: () => <div data-testid="link-step" /> }));
vi.mock('../CreateInStage', () => ({ default: () => <div data-testid="create-step" /> }));
vi.mock('@/org/OrgContext', () => ({ useOrg: () => useOrg() }));
vi.mock('@/db/processFunctions', () => ({
	studioProcessStageSave: (...args: unknown[]) => stageSave(...args),
	studioProcessStageRemove: (...args: unknown[]) => stageRemove(...args),
	studioProcessLinkActivity: (...args: unknown[]) => linkActivity(...args),
	studioProcessUnlinkActivity: (...args: unknown[]) => unlinkActivity(...args),
	studioProcessUpdate: (...args: unknown[]) => processUpdate(...args),
}));
vi.mock('@/components/atomic/molecules/ToastUndo', () => ({
	useToastUndo: () => ({ showUndo, dismiss: vi.fn() }),
}));
vi.mock('../StageDrawer', () => ({ default: () => null }));
vi.mock('react-router-dom', () => ({
	Link: ({
		to,
		children,
		className,
		...rest
	}: {
		to: string;
		children: React.ReactNode;
		className?: string;
	}) => (
		<a href={to} className={className} {...rest}>
			{children}
		</a>
	),
	useNavigate: () => vi.fn(),
	useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));

import StageView from '../StageView';

const STAGES = [
	makeStage('stage-one', { name: 'First', state: 'closed' }),
	makeStage('stage-two', { name: 'Second', sourceStageIds: ['stage-one'] }),
	makeStage('stage-three', { name: 'Third' }),
];

function renderStage(
	stageId: string,
	process: StudioProcess = makeProcess(STAGES),
	items = [] as ReturnType<typeof activityView>[],
) {
	useStageActivities.mockReturnValue({ items, loading: false });

	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-stage">
			<StageView orgId="org-1" process={process} loading={false} stageId={stageId} />
		</TranslationProvider>,
	);
}

describe('StageView', () => {
	beforeEach(() => {
		[
			useStageActivities,
			useOrg,
			showUndo,
			stageSave,
			stageRemove,
			linkActivity,
			unlinkActivity,
			processUpdate,
		].forEach((mock) => mock.mockReset());
		useOrg.mockReturnValue({ canManage: true });
		stageSave.mockResolvedValue({ stageId: 'x', version: 2 });
	});
	afterEach(cleanup);

	describe('states', () => {
		it('planned with no activity: the name, the position and the activities heading, no sentence', () => {
			renderStage('stage-two');

			expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Second');
			expect(screen.getByText('Stage 2 of 3')).toBeTruthy();
			expect(screen.getByRole('heading', { name: 'Activities' })).toBeTruthy();
			expect(screen.queryByText(/The stage is/)).toBeNull();
		});

		it('says the stage was not found, with the way back', () => {
			renderStage('stage-nine');

			expect(screen.getByText('Stage not found')).toBeTruthy();
			expect(screen.getByRole('link', { name: 'Back to the process' }).getAttribute('href')).toBe(
				'/orgs/org-1/processes/proc-1',
			);
		});

		it('closed with nothing learned: the prompt leads, and its button is the main action', () => {
			renderStage('stage-one');

			expect(screen.getAllByText('Write what we learned').length).toBeGreaterThan(0);
			expect(screen.getByRole('button', { name: 'What we learned' })).toBeTruthy();
		});

		it('closed with what we learned: the text leads and there is no main action', () => {
			const process = makeProcess([
				makeStage('stage-one', { state: 'closed', learned: 'People asked for shade' }),
			]);
			renderStage('stage-one', process);

			expect(screen.getByText('People asked for shade')).toBeTruthy();
			expect(screen.queryByRole('button', { name: 'What we learned' })).toBeNull();
		});

		it('open: "Close the stage" is the main action', () => {
			renderStage('stage-two', makeProcess([makeStage('stage-two', { state: 'open' })]));

			fireEvent.click(screen.getByRole('button', { name: 'Close the stage' }));

			expect(stageSave).toHaveBeenCalledWith(
				expect.objectContaining({ stage: { state: 'closed' }, stageId: 'stage-two' }),
			);
		});

		it('a stage outside the apps with nothing yet has no activities to list', () => {
			renderStage(
				'stage-two',
				makeProcess([makeStage('stage-two', { tool: 'outside', name: 'Second' })]),
			);

			expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Second');
			expect(screen.getByText(/Outside the apps/)).toBeTruthy();
		});

		it('skipped: says why it asks, offers a reason, and the stage keeps its place', () => {
			renderStage(
				'stage-two',
				makeProcess([makeStage('stage-two', { state: 'skipped', skipReason: 'No room' })]),
			);

			expect(screen.getByText('Why was it skipped?', { selector: 'h2' })).toBeTruthy();
			expect(screen.getByText('No room')).toBeTruthy();
			expect(screen.queryByRole('button', { name: /Open the stage|Close the stage/ })).toBeNull();
		});

		it('skipping saves at once and offers Undo, which restores the earlier state', async () => {
			renderStage('stage-two');

			fireEvent.click(screen.getByRole('button', { name: 'Stage state' }));
			fireEvent.click(screen.getByRole('menuitemradio', { name: /process\.stageState\.skipped/ }));

			await waitFor(() => expect(showUndo).toHaveBeenCalled());
			expect(stageSave).toHaveBeenCalledWith(
				expect.objectContaining({ stage: { state: 'skipped' } }),
			);

			showUndo.mock.calls[0][0].onUndo();

			expect(stageSave).toHaveBeenLastCalledWith(
				expect.objectContaining({ stage: { state: 'planned' } }),
			);
		});

		it('writes the reason of a skipped stage on leaving the field', async () => {
			renderStage('stage-two', makeProcess([makeStage('stage-two', { state: 'skipped' })]));

			fireEvent.click(screen.getByRole('button', { name: 'Why was it skipped?' }));
			const field = screen.getByRole('textbox', { name: 'Why was it skipped?' });
			fireEvent.change(field, { target: { value: 'The hall was taken' } });
			fireEvent.blur(field);

			await waitFor(() =>
				expect(stageSave).toHaveBeenCalledWith(
					expect.objectContaining({ stage: { skipReason: 'The hall was taken' } }),
				),
			);
		});

		it('a viewer sees the words and no control', () => {
			useOrg.mockReturnValue({ canManage: false });
			renderStage(
				'stage-two',
				makeProcess([makeStage('stage-two', { state: 'open', learned: 'Learned text' })]),
			);

			expect(screen.getByText('Learned text')).toBeTruthy();
			expect(screen.queryByRole('button', { name: 'Stage state' })).toBeNull();
			expect(screen.queryByRole('link', { name: /Edit stage/ })).toBeNull();
			expect(screen.queryByRole('button', { name: 'Close the stage' })).toBeNull();
		});
	});

	describe('sources', () => {
		it('lists what the stage is based on and what used it, as links', () => {
			renderStage('stage-one');
			const used = screen.getByRole('heading', { name: 'Used in' }).parentElement as HTMLElement;

			expect(
				within(used)
					.getByRole('link', { name: /Second/ })
					.getAttribute('href'),
			).toBe('/orgs/org-1/processes/proc-1/stages/stage-two');
		});

		it('says it is the first stage when there is nothing to be based on', () => {
			renderStage('stage-one');

			expect(screen.getByText('This is the first stage')).toBeTruthy();
		});

		it('says a source is no longer valid when it was skipped, with the way to fix it', () => {
			const process = makeProcess([
				makeStage('stage-one', { state: 'skipped' }),
				makeStage('stage-two', { sourceStageIds: ['stage-one'] }),
			]);
			renderStage('stage-two', process);

			expect(screen.getByText('A source of this stage is no longer valid')).toBeTruthy();
			expect(screen.getByRole('button', { name: 'Edit stage' })).toBeTruthy();
		});
	});

	describe('activities', () => {
		it('an activity that no longer exists stays listed with a way off the stage', async () => {
			unlinkActivity.mockResolvedValue({ removed: true });
			renderStage(
				'stage-two',
				makeProcess([makeStage('stage-two', { activities: [statementRef('gone')] })]),
				[activityView('gone', { lookup: 'notFound', runState: null })],
			);

			expect(screen.getByText('Activity not found')).toBeTruthy();
			fireEvent.click(screen.getByRole('button', { name: 'Remove from this stage' }));

			await waitFor(() =>
				expect(unlinkActivity).toHaveBeenCalledWith(
					expect.objectContaining({ activityId: 'gone', stageId: 'stage-two' }),
				),
			);
			expect(showUndo).toHaveBeenCalled();
		});

		it('says so in the status line when relinking from Undo fails', async () => {
			unlinkActivity.mockResolvedValue({ removed: true });
			linkActivity.mockRejectedValue(new Error('no'));
			renderStage(
				'stage-two',
				makeProcess([makeStage('stage-two', { activities: [statementRef('gone')] })]),
				[activityView('gone', { lookup: 'notFound', runState: null })],
			);

			fireEvent.click(screen.getByRole('button', { name: 'Remove from this stage' }));
			await waitFor(() => expect(showUndo).toHaveBeenCalled());
			showUndo.mock.calls[0][0].onUndo();

			expect(await screen.findByText('Could not save. Try again.')).toBeTruthy();
		});

		it('closed stage with an open activity: one quiet line and the activity as its action', () => {
			renderStage(
				'stage-two',
				makeProcess([makeStage('stage-two', { state: 'closed', learned: 'x' })]),
				[activityView('t3', { runState: 'open', label: 'Table 3 · Education' })],
			);

			const line = screen.getByText('The stage is closed and an activity is still open');
			expect(line.closest('[role="status"]')).toBeTruthy();
			expect(screen.getByRole('button', { name: 'Table 3 · Education ›' })).toBeTruthy();
		});

		it('open stage with every activity closed: the line offers to close the stage', () => {
			renderStage('stage-two', makeProcess([makeStage('stage-two', { state: 'open' })]), [
				activityView('a', { runState: 'closed' }),
			]);

			expect(screen.getByText('The stage is open and all its activities are closed')).toBeTruthy();
			fireEvent.click(
				within(
					screen
						.getByText(/all its activities are closed/)
						.closest('[role="status"]') as HTMLElement,
				).getByRole('button', { name: 'Close the stage' }),
			);

			expect(stageSave).toHaveBeenCalledWith(
				expect.objectContaining({ stage: { state: 'closed' } }),
			);
		});

		it('planned stage with an open activity: the line offers to open the stage', () => {
			renderStage('stage-two', undefined, [activityView('a', { runState: 'open' })]);

			expect(screen.getByText('The stage is planned and an activity is already open')).toBeTruthy();
		});

		it('no mismatch line when the stage and its activities agree', () => {
			renderStage('stage-two', makeProcess([makeStage('stage-two', { state: 'open' })]), [
				activityView('a', { runState: 'open' }),
			]);

			expect(screen.queryByText(/The stage is/)).toBeNull();
		});

		it('twelve sessions in a stage: the filter and the search appear, and narrow the list', () => {
			const items = Array.from({ length: 12 }, (_, index) =>
				activityView(`t${index + 1}`, {
					label: `Table ${index + 1}`,
					runState: index < 3 ? 'open' : 'closed',
				}),
			);
			renderStage('stage-two', makeProcess([makeStage('stage-two', { state: 'open' })]), items);

			expect(screen.getByRole('radiogroup', { name: 'Filter by state' })).toBeTruthy();
			fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
				target: { value: 'Table 12' },
			});

			expect(
				screen.getAllByRole('listitem').filter((li) => li.className.includes('stage-activity')),
			).toHaveLength(1);
		});

		it('eight or fewer activities: neither filter nor search', () => {
			const items = Array.from({ length: 8 }, (_, index) => activityView(`t${index}`));
			renderStage('stage-two', makeProcess([makeStage('stage-two')]), items);

			expect(screen.queryByRole('radiogroup', { name: 'Filter by state' })).toBeNull();
			expect(screen.queryByRole('searchbox')).toBeNull();
		});
	});

	describe('removing a stage', () => {
		it('removes an empty stage at once and offers Undo', async () => {
			stageRemove.mockResolvedValue({ removed: true });
			renderStage('stage-three');

			fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
			fireEvent.click(screen.getByRole('menuitem', { name: 'Remove stage' }));

			await waitFor(() => expect(stageRemove).toHaveBeenCalled());
			await waitFor(() => expect(showUndo).toHaveBeenCalled());
		});

		it('asks first when the stage holds something', () => {
			renderStage('stage-one', makeProcess(STAGES));

			fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
			fireEvent.click(screen.getByRole('menuitem', { name: 'Remove stage' }));

			expect(stageRemove).not.toHaveBeenCalled();
			expect(screen.getByText('Remove this stage?')).toBeTruthy();
		});

		it('after confirming, a stage that held something is removed with no Undo', async () => {
			stageRemove.mockResolvedValue({ removed: true });
			renderStage('stage-one', makeProcess(STAGES));

			fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
			fireEvent.click(screen.getByRole('menuitem', { name: 'Remove stage' }));
			fireEvent.click(screen.getByRole('button', { name: 'Remove stage' }));

			await waitFor(() => expect(stageRemove).toHaveBeenCalled());
			expect(showUndo).not.toHaveBeenCalled();
		});
	});
});
