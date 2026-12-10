import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import OrgMemberGate from '../OrgMemberGate';

const useOrgMock = vi.fn();

vi.mock('../OrgContext', () => ({ useOrg: () => useOrgMock() }));
vi.mock('@freedi/shared-i18n/react', () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('react-router-dom', () => ({
	Navigate: ({ to }: { to: string }) => <p>goes to {to}</p>,
	Outlet: () => <p>inside</p>,
}));

describe('OrgMemberGate', () => {
	beforeEach(() => useOrgMock.mockReset());
	afterEach(() => cleanup());

	it('waits while membership is loading', () => {
		useOrgMock.mockReturnValue({ loading: true, isSystemAdmin: false, currentRole: undefined });
		render(<OrgMemberGate />);
		expect(screen.queryByText(/goes to/)).toBeNull();
		expect(screen.queryByText('inside')).toBeNull();
	});

	it('sends someone who is not a member to the organization picker', () => {
		useOrgMock.mockReturnValue({ loading: false, isSystemAdmin: false, currentRole: undefined });
		render(<OrgMemberGate />);
		expect(screen.getByText('goes to /orgs')).toBeTruthy();
	});

	it('lets a member in', () => {
		useOrgMock.mockReturnValue({ loading: false, isSystemAdmin: false, currentRole: 'viewer' });
		render(<OrgMemberGate />);
		expect(screen.getByText('inside')).toBeTruthy();
	});

	it('lets a system admin in without a membership', () => {
		useOrgMock.mockReturnValue({ loading: false, isSystemAdmin: true, currentRole: undefined });
		render(<OrgMemberGate />);
		expect(screen.getByText('inside')).toBeTruthy();
	});

	it('keeps a confirmed screen on while the org data refreshes', () => {
		useOrgMock.mockReturnValue({
			loading: false,
			isSystemAdmin: false,
			currentRole: 'admin',
			currentOrgId: 'org1',
		});
		const { rerender } = render(<OrgMemberGate />);
		useOrgMock.mockReturnValue({
			loading: true,
			isSystemAdmin: false,
			currentRole: undefined,
			currentOrgId: 'org1',
		});
		rerender(<OrgMemberGate />);
		expect(screen.getByText('inside')).toBeTruthy();
	});

	it('waits again when the person moves to another organization', () => {
		useOrgMock.mockReturnValue({
			loading: false,
			isSystemAdmin: false,
			currentRole: 'admin',
			currentOrgId: 'org1',
		});
		const { rerender } = render(<OrgMemberGate />);
		useOrgMock.mockReturnValue({
			loading: true,
			isSystemAdmin: false,
			currentRole: undefined,
			currentOrgId: 'org2',
		});
		rerender(<OrgMemberGate />);
		expect(screen.queryByText('inside')).toBeNull();
		expect(screen.getByText('Loading…')).toBeTruthy();
	});
});
