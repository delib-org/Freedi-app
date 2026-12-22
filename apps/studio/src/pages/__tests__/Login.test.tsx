import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import Login from '../Login';

const mocks = vi.hoisted(() => ({ signInWithGoogle: vi.fn() }));

vi.mock('@/auth/AuthContext', () => ({
	useAuth: () => ({ signInWithGoogle: mocks.signInWithGoogle }),
}));

const WHAT = 'Plan a participation process and lead it, stage by stage.';
const FOR_WHOM = 'For people who lead a community or an organization.';

function renderLogin(props: React.ComponentProps<typeof Login> = {}) {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-login">
			<Login {...props} />
		</TranslationProvider>,
	);
}

describe('Login', () => {
	beforeEach(() => {
		mocks.signInWithGoogle.mockReset().mockResolvedValue(undefined);
	});
	afterEach(cleanup);

	it('says what Studio does and for whom, with an example of a process', () => {
		renderLogin();

		expect(screen.getByText(WHAT)).toBeTruthy();
		expect(screen.getByText(FOR_WHOM)).toBeTruthy();
		expect(screen.getByRole('table', { name: 'For example' })).toBeTruthy();
	});

	it('puts an invitation first: the message and which account to use, no example', () => {
		renderLogin({ message: 'Sign in to accept', messageHint: 'Use the invited address' });

		expect(screen.getByText('Sign in to accept')).toBeTruthy();
		expect(screen.getByText('Use the invited address')).toBeTruthy();
		expect(screen.getByText(WHAT)).toBeTruthy();
		expect(screen.queryByText(FOR_WHOM)).toBeNull();
		expect(screen.queryByRole('table')).toBeNull();
	});

	it('signs in with Google, and says so when it fails', async () => {
		mocks.signInWithGoogle.mockRejectedValue(new Error('closed'));
		renderLogin();
		fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));

		expect(mocks.signInWithGoogle).toHaveBeenCalledTimes(1);
		expect((await screen.findByRole('alert')).textContent).toBe(
			'Sign-in failed. Please try again.',
		);
	});
});
