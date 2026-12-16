import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { setDoc } from 'firebase/firestore';
import { MapSettings, Statement, StatementType } from '@freedi/shared-types';
import MapControlCard from '../MapControlCard';

jest.mock('firebase/firestore', () => ({ setDoc: jest.fn() }));
jest.mock('@/utils/firebaseUtils', () => ({ createStatementRef: jest.fn() }));
jest.mock('@/utils/errorHandling', () => ({ logError: jest.fn() }));
jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (text: string) => text, dir: 'ltr' }),
}));

const question = {
	statementId: 'q-1',
	statement: 'Question',
	statementType: StatementType.question,
} as Statement;

function renderCard(map: MapSettings = {}): void {
	render(<MapControlCard statement={question} settings={{ map }} />);
}

function lastWrite(): unknown {
	const calls = (setDoc as jest.Mock).mock.calls;

	return calls[calls.length - 1]?.[1];
}

describe('MapControlCard — answer filter', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		(setDoc as jest.Mock).mockResolvedValue(undefined);
	});

	it('offers the same four choices as Map settings', () => {
		renderCard();

		const group = screen.getByRole('radiogroup', { name: 'Filter by' });
		const names = Array.from(group.querySelectorAll('[role="radio"]')).map((r) => r.textContent);
		expect(names).toEqual(['None', 'Top answers', 'Agreement score', 'Average rating']);
		expect(screen.queryByText('Only show responses at or above this score')).toBeNull();
	});

	it('writes top answers as a limit with filterMetric none', () => {
		renderCard();

		fireEvent.click(screen.getByRole('radio', { name: 'Top answers' }));

		expect(lastWrite()).toEqual({
			statementSettings: { map: { filterMetric: 'none', topAnswersLimit: 6 } },
		});
	});

	it('shows the number of answers while top answers is on', () => {
		renderCard({ filterMetric: 'none', topAnswersLimit: 7 });

		expect(screen.getByRole('radio', { name: 'Top answers' })).toHaveAttribute(
			'aria-checked',
			'true',
		);
		expect(screen.getByRole('slider', { name: /Number of answers/ })).toHaveValue('7');
		expect(screen.getByText('map.topAnswersRankedBy')).toBeInTheDocument();
	});

	it('turns the limit off when the score filter is picked', () => {
		renderCard({ filterMetric: 'none', topAnswersLimit: 7 });

		fireEvent.click(screen.getByRole('radio', { name: 'Average rating' }));

		expect(lastWrite()).toEqual({
			statementSettings: { map: { filterMetric: 'average', topAnswersLimit: 0 } },
		});
	});
});
