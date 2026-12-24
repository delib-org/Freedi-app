import React from 'react';
import { render } from '@testing-library/react';
import { useHomeStatementOverlay } from '@/controllers/hooks/useHomeStatementOverlay';
import HomeMain from '../HomeMain';

const mockSubscriptions = [
	{
		userId: 'u',
		statementId: 'top',
		parentId: 'top',
		statement: { statement: 'Group', statementType: 'group' },
	},
	...Array.from({ length: 1000 }, (_, i) => ({
		userId: 'u',
		statementId: `child-${i}`,
		parentId: 'top-question',
		statement: { statement: 'Proposal', statementType: 'option' },
	})),
];
const mockState = {
	statements: { statements: [], statementSubscription: mockSubscriptions },
	creator: { creator: { uid: 'u' } },
};
jest.mock('react-router', () => ({
	useNavigate: () => jest.fn(),
	useSearchParams: () => [new URLSearchParams(), jest.fn()],
}));
jest.mock('react-redux', () => ({ useDispatch: () => jest.fn() }));
jest.mock('@/controllers/hooks/reduxHooks', () => ({
	useAppSelector: (selector: (state: typeof mockState) => unknown) => selector(mockState),
}));
jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (key: string) => key, currentLanguage: 'en' }),
}));
jest.mock('@/redux/statements/newStatementSlice', () => ({
	selectNewStatementShowModal: () => false,
}));
jest.mock('@/controllers/hooks/useHomeStatementOverlay', () => ({
	useHomeStatementOverlay: jest.fn(),
}));
jest.mock('@/controllers/hooks/useFreshMessageCounts', () => ({
	useFreshMessageCounts: jest.fn(),
}));
jest.mock('@/controllers/hooks/useReadMarks', () => ({ useReadMarks: jest.fn() }));
jest.mock('../../hooks/useLazyLoadHomeSubscriptions', () => ({
	useLazyLoadHomeSubscriptions: () => ({}),
}));
jest.mock('../../hooks/useHomeSearch', () => ({
	useHomeSearch: () => ({ spaces: [], questions: [], searching: false, failed: false }),
}));
jest.mock('../HomeOverview', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('../../inbox/HomeInbox', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('../../pin/PinJoinSheet', () => ({
	__esModule: true,
	default: () => null,
}));
it('requests fresh home overlays only for top-level subscriptions', () => {
	render(<HomeMain />);
	expect(useHomeStatementOverlay).toHaveBeenCalledWith([mockSubscriptions[0]]);
});
