import React from 'react';
import { render, screen } from '@testing-library/react';
import { useRouteError } from 'react-router';
import { recordIndexedDBError } from '@/utils/firestorePersistenceFallback';
import ErrorPage from '../ErrorPage';

jest.mock('react-router', () => ({ useRouteError: jest.fn() }));
jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/utils/errorHandling', () => ({ logError: jest.fn() }));
jest.mock('@/utils/firestorePersistenceFallback', () => ({
	isFirestoreAssertionError: (error: Error) => error.message.includes('INTERNAL ASSERTION FAILED'),
	recordIndexedDBError: jest.fn(),
}));

const mockRouteError = useRouteError as jest.Mock;

describe('ErrorPage', () => {
	beforeEach(() => jest.clearAllMocks());

	it('makes the next load skip the saved cache after a Firestore assertion', () => {
		mockRouteError.mockReturnValue(new Error('INTERNAL ASSERTION FAILED: (ID: b815)'));
		render(<ErrorPage />);

		expect(recordIndexedDBError).toHaveBeenCalledTimes(1);
		expect(screen.queryByText(/b815/)).toBeNull();
		expect(screen.getByRole('button', { name: 'Refresh Page' })).toBeTruthy();
	});

	it('keeps the saved cache and shows the message for other errors', () => {
		mockRouteError.mockReturnValue(new Error('No such page'));
		render(<ErrorPage />);

		expect(recordIndexedDBError).not.toHaveBeenCalled();
		expect(screen.getByText('No such page')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Refresh Page' })).toBeTruthy();
	});
});
