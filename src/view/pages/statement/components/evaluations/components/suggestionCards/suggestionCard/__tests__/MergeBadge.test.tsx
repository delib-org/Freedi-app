import React from 'react';
import { render, screen } from '@testing-library/react';
import { Statement } from '@freedi/shared-types';
import MergeBadge from '../MergeBadge';

jest.mock('lucide-react', () => ({
	Sparkles: () => <span data-testid="ai-icon" />,
}));
jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/controllers/hooks/useGroupMembers', () => ({
	useGroupMembers: () => ({ members: [], isLoading: false }),
}));
jest.mock('@/view/components/atomic/molecules/Sheet', () => ({
	Sheet: () => null,
}));

const CLUSTER = {
	statementId: 'c1',
	statement: 'Shared street',
	isCluster: true,
	integratedOptions: ['a', 'b', 'c'],
} as Statement;

describe('MergeBadge', () => {
	it('says a merged answer was merged from its similar answers', () => {
		render(<MergeBadge cluster={CLUSTER} />);

		expect(screen.getByText('Merged from 3 similar answers')).toBeInTheDocument();
		expect(screen.queryByTestId('ai-icon')).not.toBeInTheDocument();
	});

	it('marks an AI proposal as combined with AI', () => {
		render(<MergeBadge cluster={CLUSTER} isAiProposal />);

		expect(screen.getByText('Combined with AI from 3 answers')).toBeInTheDocument();
		expect(screen.getByTestId('ai-icon')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Show the originals' })).toBeInTheDocument();
	});
});
