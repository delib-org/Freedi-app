import React from 'react';
import { render, screen } from '@testing-library/react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { logError } from '@/utils/errorHandling';
import { recordIndexedDBError } from '@/utils/firestorePersistenceFallback';
import ErrorPage from '../ErrorPage';

jest.mock('react-router', () => ({
	useRouteError: jest.fn(),
	isRouteErrorResponse: jest.fn(() => false),
}));
jest.mock('@/view/pages/page404/Page404', () => ({
	__esModule: true,
	default: () => <p>not found page</p>,
}));
jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/utils/errorHandling', () => ({ logError: jest.fn() }));
jest.mock('@/utils/firestorePersistenceFallback', () => ({
	isFirestoreAssertionError: (error: Error) => error.message.includes('INTERNAL ASSERTION FAILED'),
	recordIndexedDBError: jest.fn(),
}));

const mockRouteError = useRouteError as jest.Mock;
const mockIsResponse = isRouteErrorResponse as unknown as jest.Mock;

describe('ErrorPage', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockIsResponse.mockReturnValue(false);
	});

	it('makes the next load skip the saved cache after a Firestore assertion', () => {
		mockRouteError.mockReturnValue(new Error('INTERNAL ASSERTION FAILED: (ID: b815)'));
		render(<ErrorPage />);

		expect(recordIndexedDBError).toHaveBeenCalledTimes(1);
		expect(screen.getByRole('button', { name: 'Refresh Page' })).toBeTruthy();
	});

	it('keeps the saved cache for other errors', () => {
		mockRouteError.mockReturnValue(new Error('Something else'));
		render(<ErrorPage />);

		expect(recordIndexedDBError).not.toHaveBeenCalled();
		expect(logError).toHaveBeenCalledTimes(1);
	});

	it('keeps the raw message folded away, outside what is read aloud', () => {
		mockRouteError.mockReturnValue(new Error('at vendor.js:1850'));
		render(<ErrorPage />);

		const details = screen.getByText('at vendor.js:1850').closest('details');
		expect(details?.open).toBe(false);
		expect(screen.getByRole('alert').textContent).not.toContain('vendor.js');
	});

	it('leads home with a full page load', () => {
		mockRouteError.mockReturnValue(new Error('Something else'));
		render(<ErrorPage />);

		expect(screen.getByRole('link', { name: 'Take me home' }).getAttribute('href')).toBe('/home');
	});

	it.each([
		['no error (the catch-all route)', null, false],
		['a 404 from the router', { status: 404, statusText: 'Not Found' }, true],
	])('shows the 404 page for %s', (_name, error, isResponse) => {
		mockRouteError.mockReturnValue(error);
		mockIsResponse.mockReturnValue(isResponse);
		render(<ErrorPage />);

		expect(screen.getByText('not found page')).toBeTruthy();
		expect(logError).not.toHaveBeenCalled();
	});
});
