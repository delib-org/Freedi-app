import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import { makeStage } from '@/process/__tests__/fixtures';

vi.mock('react-router-dom', () => ({
	Link: ({
		to,
		children,
		className,
		...rest
	}: {
		to: string;
		children: React.ReactNode;
		className?: string;
	}) => (
		<a href={to} className={className} {...rest}>
			{children}
		</a>
	),
}));

import StageRow from '../StageRow';

function renderRow(stage = makeStage()) {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-stage-row">
			<ul>
				<StageRow stage={stage} number={1} href="/stage" />
			</ul>
		</TranslationProvider>,
	);
}

describe('StageRow tools', () => {
	afterEach(cleanup);

	it('shows one icon for a legacy stage that has only `tool`', () => {
		renderRow(makeStage({ tool: 'join', tools: undefined }));

		expect(screen.getByRole('img', { name: /Live session · Join/ })).toBeTruthy();
		expect(screen.queryByRole('img', { name: /Table registration/ })).toBeNull();
	});

	it('shows an icon for every tool of the stage ("Tables · Join")', () => {
		renderRow(makeStage({ tool: 'tables', tools: ['tables', 'join'] }));

		expect(screen.getByRole('img', { name: /Table registration · Tables/ })).toBeTruthy();
		expect(screen.getByRole('img', { name: /Live session · Join/ })).toBeTruthy();
	});

	it('adds the tool an activity names when the stage list lacks it', () => {
		renderRow(
			makeStage({
				tools: ['tables'],
				activities: [
					{
						kind: 'statement',
						activityId: 'j1',
						statementId: 'j1',
						title: 'J',
						addedBy: 'u',
						addedAt: 1,
						tool: 'join',
					},
				],
			}),
		);

		expect(screen.getAllByRole('img').length).toBeGreaterThanOrEqual(2);
	});
});
