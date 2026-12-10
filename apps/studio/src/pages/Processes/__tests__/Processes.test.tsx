import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import type { ProcessListItem } from '@/db/process';
import { makeProcess } from '@/process/__tests__/fixtures';
import Processes from '../Processes';

const mocks = vi.hoisted(() => ({
	list: { data: [] as ProcessListItem[], loading: false, error: null as Error | null },
	canManage: true,
	navigate: vi.fn(),
	listRenders: 0,
}));

vi.mock('react-router-dom', () => ({
	useParams: () => ({ orgId: 'org-1' }),
	useNavigate: () => mocks.navigate,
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
	useProcessList: () => {
		mocks.listRenders += 1;

		return mocks.list;
	},
}));

vi.mock('@/org/OrgContext', () => ({ useOrg: () => ({ canManage: mocks.canManage }) }));

vi.mock('../../_shared/StudioPage', () => ({
	default: ({
		title,
		actions,
		children,
	}: {
		title?: string;
		actions?: React.ReactNode;
		children: React.ReactNode;
	}) => (
		<div>
			<h1>{title}</h1>
			{actions}
			{children}
		</div>
	),
}));

vi.mock('../../_process/ProcessStep', () => ({
	default: () => <div role="dialog">process step</div>,
}));

function renderScreen() {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-processes">
			<Processes />
		</TranslationProvider>,
	);
}

function item(processId: string, overrides = {}): ProcessListItem {
	return {
		process: makeProcess({ processId, name: `Process ${processId}`, ...overrides }),
		derived: false,
	};
}

describe('Processes', () => {
	beforeEach(() => {
		mocks.list = { data: [], loading: false, error: null };
		mocks.canManage = true;
		mocks.listRenders = 0;
	});
	afterEach(cleanup);

	it('shows a first-run card with the two ways to start, to a manager', () => {
		renderScreen();

		expect(screen.getByText('No processes yet')).toBeTruthy();
		expect(screen.getAllByRole('button', { name: /New process/ })).toHaveLength(1);
		expect(screen.getByRole('button', { name: /Start with AI/ })).toBeTruthy();
	});

	it('opens the New process step', () => {
		renderScreen();
		fireEvent.click(screen.getByRole('button', { name: /New process/ }));

		expect(screen.getByRole('dialog')).toBeTruthy();
	});

	it('shows a viewer one line and no way to create', () => {
		mocks.canManage = false;
		renderScreen();

		expect(screen.getByText('Processes will appear here once an admin creates them.')).toBeTruthy();
		expect(screen.queryByRole('button', { name: /New process/ })).toBeNull();
	});

	it('shows card placeholders while loading', () => {
		mocks.list = { data: [], loading: true, error: null };
		const { container } = renderScreen();

		expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
		expect(screen.queryByText('No processes yet')).toBeNull();
	});

	it('says what went wrong and offers to try again', () => {
		mocks.list = { data: [], loading: false, error: new Error('x') };
		renderScreen();
		const before = mocks.listRenders;
		fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

		expect(screen.getByText('Could not load the processes.')).toBeTruthy();
		expect(mocks.listRenders).toBeGreaterThan(before);
	});

	it('lists running processes and folds the ended ones', () => {
		mocks.list = {
			data: [item('a'), item('b', { status: 'goalReached' })],
			loading: false,
			error: null,
		};
		renderScreen();

		expect(screen.getByText('Process a')).toBeTruthy();
		expect(screen.queryByText('Process b')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: /Ended processes \(1\)/ }));
		expect(screen.getByText('Process b')).toBeTruthy();
	});
});
