import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import type { StudioProcess } from '@freedi/shared-types';
import { makeProcess, makeStage } from '@/process/__tests__/fixtures';
import Process from '../Process';

const mocks = vi.hoisted(() => ({
	state: { data: null as StudioProcess | null, loading: false, error: null as Error | null },
	canManage: true,
	update: vi.fn(),
	navigate: vi.fn(),
	processReads: 0,
	search: new URLSearchParams(),
	setSearch: vi.fn(),
	linked: false,
}));

vi.mock('react-router-dom', () => ({
	useParams: () => ({ orgId: 'org-1', processId: 'proc-1' }),
	useNavigate: () => mocks.navigate,
	useSearchParams: () => [mocks.search, mocks.setSearch],
	Link: ({
		to,
		children,
		className,
	}: {
		to: string;
		children: React.ReactNode;
		className?: string;
	}) => (
		<a href={to} className={className}>
			{children}
		</a>
	),
}));

vi.mock('@/db/process', () => ({
	useProcess: () => {
		mocks.processReads += 1;

		return mocks.state;
	},
}));
vi.mock('@/db/orgActivities', () => ({
	useOrgActivity: () => ({
		data: mocks.linked ? { statementId: 'proc-1' } : null,
		loading: false,
		error: null,
	}),
}));
vi.mock('@/org/OrgContext', () => ({ useOrg: () => ({ canManage: mocks.canManage }) }));
vi.mock('@/db/processFunctions', () => ({
	studioProcessUpdate: mocks.update,
	studioProcessStageSave: vi.fn(),
	studioProcessStageRemove: vi.fn(),
	studioProcessLinkActivity: vi.fn(),
	studioProcessResolveRef: vi.fn().mockResolvedValue({ items: [] }),
	studioProcessCreate: vi.fn(),
}));
vi.mock('@/components/atomic/molecules/ToastUndo', () => ({
	useToastUndo: () => ({ showUndo: vi.fn() }),
}));
vi.mock('../../_shared/StudioPage', () => ({
	default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('../ProcessShareModals', () => ({ default: () => <div>share</div> }));
vi.mock('../../_activity/PlanRatingCard', () => ({
	default: () => <div>rating</div>,
	hasRatedPlan: () => false,
}));

function renderScreen() {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-process">
			<Process />
		</TranslationProvider>,
	);
}

function openArchive() {
	// The head's menu is the first "More actions" on the screen; the rows' menus follow it.
	fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0]);
	fireEvent.click(screen.getByRole('menuitem', { name: 'Archive process' }));
}

const twoStages = [
	makeStage({ stageId: 'st_a', name: 'Collect', state: 'closed' }),
	makeStage({ stageId: 'st_b', name: 'Vote', state: 'open' }),
];

describe('Process', () => {
	beforeEach(() => {
		mocks.state = { data: makeProcess({ stages: twoStages }), loading: false, error: null };
		mocks.canManage = true;
		mocks.update.mockReset().mockResolvedValue({});
		mocks.navigate.mockReset();
		mocks.processReads = 0;
		mocks.search = new URLSearchParams();
		mocks.setSearch.mockReset();
		mocks.linked = false;
	});
	afterEach(cleanup);

	it('shows placeholders while loading', () => {
		mocks.state = { data: null, loading: true, error: null };
		const { container } = renderScreen();

		expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
	});

	it('says when the process is not found, with a way back', () => {
		mocks.state = { data: null, loading: false, error: null };
		renderScreen();

		expect(screen.getByText('Process not found')).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Back to processes' })).toBeTruthy();
	});

	it('says the process could not be loaded and offers to try again', () => {
		mocks.state = { data: null, loading: false, error: new Error('x') };
		renderScreen();

		expect(screen.getByText('Could not load the processes.')).toBeTruthy();
		const before = mocks.processReads;
		fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
		expect(mocks.processReads).toBeGreaterThan(before);
	});

	it('warns that archiving cannot be undone only for a linked top', () => {
		mocks.linked = true;
		renderScreen();
		openArchive();
		expect(screen.getByText(/cannot be undone/)).toBeTruthy();
	});

	it('uses the plain archive text for an owned top', () => {
		mocks.linked = false;
		renderScreen();
		openArchive();
		expect(screen.getByText('The process will be hidden.')).toBeTruthy();
		expect(screen.queryByText(/cannot be undone/)).toBeNull();
	});

	it('lands on the new stage when the process already happened', async () => {
		mocks.state = {
			data: makeProcess({ alreadyHappened: true, stages: twoStages }),
			loading: false,
			error: null,
		};
		renderScreen();
		fireEvent.click(screen.getByRole('button', { name: /Add stage/ }));
		const dialog = await screen.findByRole('dialog');
		fireEvent.change(dialog.querySelector('input') as HTMLInputElement, {
			target: { value: 'Evidence' },
		});
		fireEvent.click(screen.getByRole('checkbox', { name: /Document/ }));
		fireEvent.click(screen.getByRole('button', { name: 'Save' }));

		await waitFor(() => expect(mocks.navigate).toHaveBeenCalledTimes(1));
		expect(mocks.navigate.mock.calls[0][0]).toMatch(
			/^\/orgs\/org-1\/processes\/proc-1\/stages\/st_/,
		);
	});

	it('opens Edit stage for ?editStage and removes the param (replace) when it closes', async () => {
		mocks.search = new URLSearchParams('editStage=st_b');
		renderScreen();
		const dialog = await screen.findByRole('dialog');

		expect((dialog.querySelector('input') as HTMLInputElement).value).toBe('Vote');
		fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(mocks.setSearch).toHaveBeenCalledTimes(1);
		const [updater, options] = mocks.setSearch.mock.calls[0];
		expect(options).toEqual({ replace: true });
		expect(updater(mocks.search).has('editStage')).toBe(false);
	});

	it('ignores an unknown ?editStage and a viewer', () => {
		mocks.search = new URLSearchParams('editStage=nope');
		renderScreen();
		expect(screen.queryByRole('dialog')).toBeNull();
		cleanup();
		mocks.canManage = false;
		mocks.search = new URLSearchParams('editStage=st_b');
		renderScreen();
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('shows the goal and every stage in order', () => {
		renderScreen();

		expect(screen.getByRole('heading', { level: 1, name: 'Pool rules' })).toBeTruthy();
		expect(screen.getByText('Agree on the pool rules before summer')).toBeTruthy();
		const rows = screen.getByRole('list', { name: 'Stages' }).querySelectorAll('li');
		expect(rows[0].textContent).toContain('Collect');
		expect(rows[1].textContent).toContain('Vote');
	});

	it('asks a manager for the goal when a legacy process has none', async () => {
		mocks.state = {
			data: makeProcess({ goal: undefined, stages: twoStages }),
			loading: false,
			error: null,
		};
		renderScreen();
		const prompt = screen.getByRole('button', { name: /goal/i });

		expect(prompt).toBeTruthy();
	});

	it('does not ask a viewer for a goal', () => {
		mocks.canManage = false;
		mocks.state = {
			data: makeProcess({ goal: undefined, stages: twoStages }),
			loading: false,
			error: null,
		};
		renderScreen();

		expect(screen.queryByRole('button', { name: /goal/i })).toBeNull();
	});

	it('gives a viewer no edit controls', () => {
		mocks.canManage = false;
		renderScreen();

		expect(screen.queryByRole('button', { name: /Add stage/ })).toBeNull();
		expect(screen.queryByRole('button', { name: 'End the process' })).toBeNull();
		expect(screen.queryByRole('button', { name: /More|menu/i })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Reopen' })).toBeNull();
	});

	it('shows a manager the add and end controls', () => {
		renderScreen();

		expect(screen.getByRole('button', { name: /Add stage/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'End the process' })).toBeTruthy();
	});

	it('ends the process with the outcome and a closing note', async () => {
		renderScreen();
		fireEvent.click(screen.getByRole('button', { name: 'End the process' }));
		const dialog = await screen.findByRole('dialog');
		const submit = Array.from(dialog.querySelectorAll('button')).find(
			(b) => b.textContent === 'End the process',
		) as HTMLButtonElement;

		expect(submit.disabled).toBe(true);
		fireEvent.click(screen.getAllByRole('radio')[0]);
		expect(submit.disabled).toBe(false);
		fireEvent.click(submit);

		await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
		expect(mocks.update.mock.calls[0][0].patch.status).toMatch(/goal(Not)?Reached/);
	});

	it('shows the outcome of an ended process and reopens it', async () => {
		mocks.state = {
			data: makeProcess({ status: 'goalReached', closingNote: 'Done well', stages: twoStages }),
			loading: false,
			error: null,
		};
		renderScreen();

		expect(screen.getByText('Done well')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'End the process' })).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Reopen' }));

		await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
		expect(mocks.update.mock.calls[0][0].patch).toEqual({ status: 'running' });
	});
});
