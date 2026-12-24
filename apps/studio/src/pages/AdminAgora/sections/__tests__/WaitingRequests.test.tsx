import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';

const listAccessRequests = vi.fn();
const approveAccessRequest = vi.fn();

vi.mock('@/db/agoraAccess', () => ({
	listAccessRequests: (...args: unknown[]) => listAccessRequests(...args),
	approveAccessRequest: (...args: unknown[]) => approveAccessRequest(...args),
	declineAccessRequest: vi.fn(),
	countAccessRequests: async () => 0,
}));

// The router resolves its own copy of React under vitest; the row only needs a link
vi.mock('react-router-dom', () => ({
	Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));

import WaitingRequests from '../WaitingRequests';

const ROW = {
	requestId: 'r1',
	uid: 'u1',
	role: 'teacher',
	fullName: 'Dana Levi',
	applicantEmail: 'dana@private.org',
	schoolId: 's1',
	schoolName: 'School 1',
	source: 'link',
	status: 'pending',
	createdAt: 1,
	lastUpdate: 1,
};

function renderRequests(onApproved = vi.fn()) {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-language">
			<WaitingRequests schoolId="s1" onApproved={onApproved} />
		</TranslationProvider>,
	);
}

describe('WaitingRequests', () => {
	beforeEach(() => {
		listAccessRequests.mockReset();
		approveAccessRequest.mockReset();
	});
	afterEach(cleanup);

	it("shows this school's waiting teacher and approves them in place", async () => {
		listAccessRequests.mockResolvedValueOnce({ requests: [ROW] });
		listAccessRequests.mockResolvedValue({ requests: [] });
		approveAccessRequest.mockResolvedValue({});
		const onApproved = vi.fn();
		renderRequests(onApproved);

		await waitFor(() => expect(screen.getByText('Dana Levi')).toBeTruthy());
		expect(listAccessRequests).toHaveBeenCalledWith('pending', 's1');
		expect(screen.getByText('dana@private.org')).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
		await waitFor(() => expect(onApproved).toHaveBeenCalledTimes(1));
		expect(approveAccessRequest).toHaveBeenCalledWith({ requestId: 'r1' });
		await waitFor(() => expect(screen.queryByText('Dana Levi')).toBeNull());
	});

	it('renders nothing when nobody waits', async () => {
		listAccessRequests.mockResolvedValue({ requests: [] });
		const { container } = renderRequests();
		await waitFor(() => expect(listAccessRequests).toHaveBeenCalled());
		expect(container.textContent).toBe('');
	});
});
