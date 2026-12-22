import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import OrgPicker from '../OrgPicker';

const mocks = vi.hoisted(() => ({
	orgs: [] as { organizationId: string; name: string; questionCount: number }[],
}));

vi.mock('react-router-dom', () => ({
	Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));

vi.mock('@/org/OrgContext', () => ({
	useOrg: () => ({
		orgs: mocks.orgs,
		memberships: [{ organizationId: 'org-1', role: 'viewer' }],
		isSystemAdmin: false,
		loading: false,
	}),
}));

vi.mock('../../_shared/StudioPage', () => ({
	default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const LEAD = 'Choose an organization to see its processes.';

function renderPicker() {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-org-picker">
			<OrgPicker />
		</TranslationProvider>,
	);
}

describe('OrgPicker', () => {
	beforeEach(() => {
		mocks.orgs = [{ organizationId: 'org-1', name: 'Hazorea', questionCount: 3 }];
	});
	afterEach(cleanup);

	it('says what choosing an organization leads to', () => {
		renderPicker();

		expect(screen.getByText(LEAD)).toBeTruthy();
		expect(screen.getByRole('link', { name: /Hazorea/ }).getAttribute('href')).toBe('/orgs/org-1');
	});

	it('shows no count: the stored one is not lowered when a process is archived', () => {
		renderPicker();

		expect(screen.queryByText(/3|questions/)).toBeNull();
	});

	it('does not ask to choose when there is nothing to choose from', () => {
		mocks.orgs = [];
		renderPicker();

		expect(screen.queryByText(LEAD)).toBeNull();
		expect(screen.getByText('You are not a member of any organization yet.')).toBeTruthy();
	});
});
