import React from 'react';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import type { MapSettings, Statement } from '@freedi/shared-types';
import { setDoc } from 'firebase/firestore';
import MapAdminPanel from '../MapAdminPanel';
import type { LocalMapFilter } from '../mapLocalFilter';

jest.mock('firebase/firestore', () => ({ setDoc: jest.fn() }));
jest.mock('@/utils/firebaseUtils', () => ({ createStatementRef: jest.fn() }));
jest.mock('@/utils/errorHandling', () => ({ logError: jest.fn() }));
jest.mock('@/controllers/db/synthesis/synthesisOperations', () => ({
	previewThemeRebuild: jest.fn(),
	applyThemeRebuild: jest.fn(),
}));
jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (text: string) => text, dir: 'ltr' }),
}));

const statement = { statementId: 'q-1', statement: 'Question' } as unknown as Statement;

function renderPanel(canConfigure: boolean): void {
	render(
		<MapAdminPanel
			statement={statement}
			settings={{}}
			canConfigure={canConfigure}
			localFilter={null}
			onLocalFilterChange={jest.fn()}
			applyToEveryone
			onApplyToEveryoneChange={jest.fn()}
		/>,
	);
	// The drawer is aria-hidden until the gear handle opens it.
	fireEvent.click(screen.getByRole('button', { name: 'Map settings' }));
}

describe('MapAdminPanel — Re-theme with AI section', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		document.body.innerHTML = '';
		localStorage.clear();
	});

	it('shows the section with the button and its explanation to an admin', () => {
		renderPanel(true);

		const section = screen.getByTestId('map-theme-rebuild');
		expect(section).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Re-theme with AI' })).toBeInTheDocument();
		expect(
			screen.getByText(
				"Let AI regroup all ideas into themes. You'll see a preview before anything changes.",
			),
		).toBeInTheDocument();
	});

	it('hides the section from a viewer who may only filter', () => {
		renderPanel(false);

		expect(screen.queryByTestId('map-theme-rebuild')).toBeNull();
		expect(screen.queryByRole('button', { name: 'Re-theme with AI' })).toBeNull();
		// The filter section is still there for the permitted viewer.
		expect(screen.getByRole('radiogroup', { name: 'Filter by' })).toBeInTheDocument();
	});
});

interface FilterRenderOptions {
	map?: MapSettings;
	canConfigure?: boolean;
	applyToEveryone?: boolean;
	localFilter?: LocalMapFilter | null;
	liveResults?: boolean;
}

function renderFilter({
	map = {},
	canConfigure = true,
	applyToEveryone = true,
	localFilter = null,
	liveResults = false,
}: FilterRenderOptions = {}): jest.Mock {
	const onLocalFilterChange = jest.fn();
	render(
		<MapAdminPanel
			statement={{ ...statement, statementSettings: { showEvaluation: liveResults } } as Statement}
			settings={{ map }}
			canConfigure={canConfigure}
			localFilter={localFilter}
			onLocalFilterChange={onLocalFilterChange}
			applyToEveryone={applyToEveryone}
			onApplyToEveryoneChange={jest.fn()}
		/>,
	);
	fireEvent.click(screen.getByRole('button', { name: 'Map settings' }));

	return onLocalFilterChange;
}

function lastSharedWrite(): unknown {
	const calls = (setDoc as jest.Mock).mock.calls;

	return calls[calls.length - 1]?.[1];
}

describe('MapAdminPanel — answer filter', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		document.body.innerHTML = '';
		localStorage.clear();
		(setDoc as jest.Mock).mockResolvedValue(undefined);
	});

	it('offers none, top answers, agreement and average, in that order', () => {
		renderFilter();

		const names = screen
			.getAllByRole('radio')
			.slice(0, 4)
			.map((radio) => radio.textContent);
		expect(names).toEqual(['None', 'Top answers', 'Agreement score', 'Average rating']);
	});

	it('says nothing about a score when there is no filter', () => {
		renderFilter();

		expect(screen.queryByText('Only show responses at or above this score')).toBeNull();
		expect(screen.queryByRole('slider', { name: 'Number of answers' })).toBeNull();
	});

	it('writes top answers as a limit of 6 with filterMetric none, for everyone', () => {
		renderFilter({ map: { filterMetric: 'consensus', minConsensus: 0.2 } });

		fireEvent.click(screen.getByRole('radio', { name: 'Top answers' }));

		expect(lastSharedWrite()).toEqual({
			statementSettings: { map: { filterMetric: 'none', topAnswersLimit: 6 } },
		});
	});

	it('shows the number slider and no score line while top answers is on', () => {
		renderFilter({ map: { filterMetric: 'none', topAnswersLimit: 6 } });

		expect(screen.getByRole('radio', { name: 'Top answers' })).toHaveAttribute(
			'aria-checked',
			'true',
		);
		const slider = screen.getByRole('slider', { name: 'Number of answers' });
		expect(slider).toHaveValue('6');
		expect(slider).toHaveAttribute('min', '1');
		expect(slider).toHaveAttribute('max', '20');
		expect(screen.getByText('map.topAnswersRankedBy')).toBeInTheDocument();
		expect(screen.queryByText('Only show responses at or above this score')).toBeNull();
	});

	it('writes the number from the slider', () => {
		renderFilter({ map: { filterMetric: 'none', topAnswersLimit: 6 } });

		fireEvent.change(screen.getByRole('slider', { name: 'Number of answers' }), {
			target: { value: '9' },
		});

		expect(lastSharedWrite()).toEqual({
			statementSettings: { map: { filterMetric: 'none', topAnswersLimit: 9 } },
		});
	});

	it('turns top answers off when a score filter is picked', () => {
		renderFilter({ map: { filterMetric: 'none', topAnswersLimit: 6 } });

		fireEvent.click(screen.getByRole('radio', { name: 'Agreement score' }));

		expect(lastSharedWrite()).toEqual({
			statementSettings: { map: { filterMetric: 'consensus', topAnswersLimit: 0 } },
		});
	});

	it('explains the score only for a score filter', () => {
		renderFilter({ map: { filterMetric: 'average' } });

		expect(screen.getByText('Only show responses at or above this score')).toBeInTheDocument();
		expect(screen.queryByText('map.topAnswersRankedBy')).toBeNull();
	});

	it('says who does not see the filter yet: nobody with results off, then people who have not rated', () => {
		renderFilter({ map: { filterMetric: 'none', topAnswersLimit: 6 } });
		expect(screen.getByRole('note')).toHaveTextContent('map.filterAppliesWhenResultsOn');

		cleanup();
		renderFilter({ map: { filterMetric: 'none', topAnswersLimit: 6 }, liveResults: true });
		expect(screen.getByRole('note')).toHaveTextContent('map.filterAfterRating');
	});

	it('keeps an "only me" choice on this device, with every field', () => {
		const onLocal = renderFilter({ applyToEveryone: false });

		fireEvent.click(screen.getByRole('radio', { name: 'Top answers' }));

		expect(setDoc).not.toHaveBeenCalled();
		expect(onLocal).toHaveBeenCalledWith({
			filterMetric: 'none',
			minConsensus: -1,
			minAverageEvaluation: -1,
			topAnswersLimit: 6,
		});
	});

	it('lets a permitted viewer use top answers on their own view', () => {
		const onLocal = renderFilter({
			canConfigure: false,
			localFilter: {
				filterMetric: 'none',
				minConsensus: -1,
				minAverageEvaluation: -1,
				topAnswersLimit: 4,
			},
		});

		expect(screen.getByRole('slider', { name: 'Number of answers' })).toHaveValue('4');
		fireEvent.click(screen.getByRole('radio', { name: 'None' }));

		expect(setDoc).not.toHaveBeenCalled();
		expect(onLocal).toHaveBeenCalledWith(
			expect.objectContaining({ filterMetric: 'none', topAnswersLimit: 0 }),
		);
	});
});
