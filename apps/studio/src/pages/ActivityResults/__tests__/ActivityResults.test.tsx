import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import { StatementType, type Statement } from '@freedi/shared-types';

function option(
	id: string,
	text: string,
	consensus: number,
	raters: number,
	extra = {},
): Statement {
	return {
		statementId: id,
		statement: text,
		statementType: StatementType.option,
		parentId: 'q1',
		createdAt: 1,
		consensus,
		evaluation: { numberOfEvaluators: raters },
		...extra,
	} as Statement;
}

const state = vi.hoisted(() => ({
	canManage: true,
	search: '',
	children: [] as unknown[],
	hasAnswers: true,
	settings: {} as Record<string, unknown>,
	error: null as { code: string } | null,
	exported: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
	Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
		<a href={to}>{children}</a>
	),
	useParams: () => ({ orgId: 'org-1', processId: 'p1', aId: 'q1' }),
	useSearchParams: () => [new URLSearchParams(state.search), vi.fn()],
}));
vi.mock('@/org/OrgContext', () => ({ useOrg: () => ({ canManage: state.canManage }) }));
vi.mock('../useActivityTarget', () => ({
	useActivityTarget: () => ({
		loading: false,
		notFound: false,
		target: {
			questionIds: ['q1'],
			questions: [
				{
					statementId: 'q1',
					statement: 'How do we get to work?',
					statementSettings: state.settings,
				},
			],
			tool: 'main',
			title: 'Commute',
			hasAnswers: state.hasAnswers,
		},
	}),
}));
vi.mock('@/db/process', () => ({ useStageIdOfActivity: () => 's_q1' }));
vi.mock('@/db/surveyResults', () => ({
	useChildrenOfParents: () => ({ data: state.children, loading: false, error: state.error }),
}));
vi.mock('@/db/processFunctions', () => ({
	studioActivityExport: (...args: unknown[]) => state.exported(...args),
}));
vi.mock('@freedi/shared-utils', async (importOriginal) => ({
	...(await importOriginal<typeof import('@freedi/shared-utils')>()),
	buildExportFile: vi.fn(),
}));
vi.mock('@/pages/_shared/StudioPage', () => ({
	default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import ActivityResults from '../ActivityResults';

function renderPage() {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-language">
			<ActivityResults />
		</TranslationProvider>,
	);
}

beforeEach(() => {
	state.canManage = true;
	state.search = '';
	state.hasAnswers = true;
	state.settings = {};
	state.error = null;
	state.children = [
		option('a', 'Bike lanes', 0.2, 4),
		option('b', 'Free buses', 0.7, 11),
		option('h', 'Secret', 0.9, 5, { hide: true }),
	];
});
afterEach(cleanup);

describe('ActivityResults', () => {
	it('ranks answers best-first with agreement and how many rated, counts only', () => {
		renderPage();

		const items = screen.getAllByRole('listitem');
		expect(items[0].textContent).toContain('Free buses');
		expect(items[0].textContent).toContain('Agreement +70');
		expect(items[0].textContent).toContain('11 rated');
		expect(items[1].textContent).toContain('Bike lanes');
		expect(screen.queryByText('Secret')).toBeNull();
		expect(screen.getByText('1 hidden answers are not ranked')).toBeTruthy();
	});

	it('opens in the activity tool lens and switches lens with the segmented control', () => {
		renderPage();

		const tabs = screen.getAllByRole('tab');
		expect(tabs.map((tab) => tab.textContent)).toEqual(['Freedi', 'Mass Consensus', 'Join']);
		expect(tabs[0].getAttribute('aria-selected')).toBe('true');
		expect(screen.getByText('As participants see it')).toBeTruthy();
	});

	it('takes the lens from the address', () => {
		state.search = 'lens=join';
		renderPage();

		expect(screen.getAllByRole('tab')[2].getAttribute('aria-selected')).toBe('true');
		expect(screen.queryByText('As participants see it')).toBeNull();
	});

	it('shows the export for an admin and offers JSON and CSV', async () => {
		renderPage();

		fireEvent.click(screen.getByRole('button', { name: 'Export' }));

		expect(await screen.findByText('Export JSON')).toBeTruthy();
		expect(screen.getByText('Export CSV')).toBeTruthy();
	});

	it('asks the server for the question and says how many items were exported', async () => {
		state.exported.mockResolvedValue({
			mainStatement: { statement: 'Q' },
			subStatements: [],
			meta: { total: 7, hiddenCount: 0, skippedEmptyThemes: 0, exportedAt: 1 },
		});
		renderPage();

		fireEvent.click(screen.getByRole('button', { name: 'Export' }));
		fireEvent.click(await screen.findByText('Export JSON'));

		await waitFor(() => expect(screen.getByText('Exported 7 items')).toBeTruthy());
		expect(state.exported).toHaveBeenCalledWith({
			organizationId: 'org-1',
			processId: 'p1',
			activityId: 'q1',
			questionId: 'q1',
		});
	});

	it('says so when the server refuses the export', async () => {
		state.exported.mockRejectedValue({ code: 'functions/permission-denied' });
		renderPage();

		fireEvent.click(screen.getByRole('button', { name: 'Export' }));
		fireEvent.click(await screen.findByText('Export CSV'));

		await waitFor(() =>
			expect(screen.getByText("Only the organization's admins can export")).toBeTruthy(),
		);
	});

	it('gives a viewer no export button', () => {
		state.canManage = false;
		renderPage();

		expect(screen.queryByRole('button', { name: 'Export' })).toBeNull();
		expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0);
	});

	it('says so when there are no answers yet', () => {
		state.children = [];
		renderPage();

		expect(screen.getByText('No answers yet')).toBeTruthy();
	});

	it('says nobody has rated yet, and too early when fewer than three rated', () => {
		state.children = [option('a', 'A', 0, 0)];
		renderPage();
		expect(screen.getByText('Nobody has rated yet')).toBeTruthy();
		cleanup();

		state.children = [option('a', 'A', 0.5, 2)];
		renderPage();
		expect(
			screen.getByText('Fewer than 3 people rated each answer: too early to read'),
		).toBeTruthy();
	});

	it('names the Join fallback when the question sorts at random, and the live-results line when off', () => {
		state.search = 'lens=join';
		state.settings = { defaultSortType: 'random', showEvaluation: false };
		renderPage();

		expect(screen.getByText('In Join the order is random; ranked here by agreement')).toBeTruthy();
		expect(screen.getByText('Participants do not see the results right now')).toBeTruthy();
	});

	it('refuses with a clear line when the rules refuse the read', () => {
		state.error = { code: 'permission-denied' };
		renderPage();

		expect(screen.getByText('You do not have access to these results')).toBeTruthy();
	});

	it('says an activity without answers has none to rank', () => {
		state.hasAnswers = false;
		renderPage();

		expect(screen.getByText('This activity has no answers to rank')).toBeTruthy();
	});

	it('renders no edit controls apart from the export and the lens switch', () => {
		state.canManage = false;
		renderPage();

		expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
		expect(screen.queryAllByRole('textbox')).toHaveLength(0);
	});
});
