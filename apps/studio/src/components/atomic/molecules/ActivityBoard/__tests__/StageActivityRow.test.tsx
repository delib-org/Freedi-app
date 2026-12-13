import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import { activityView } from '@/pages/Stage/__tests__/fixtures';
import StageActivityRow from '../StageActivityRow';

describe('StageActivityRow', () => {
	afterEach(cleanup);

	it('shows the quick actions as buttons on the row', () => {
		const openResults = vi.fn();
		render(
			<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-stage-activity-row">
				<ul>
					<StageActivityRow
						item={activityView('a1')}
						actions={[]}
						quickActions={[{ id: 'results', label: 'Results', onSelect: openResults }]}
						onSelect={vi.fn()}
					/>
				</ul>
			</TranslationProvider>,
		);

		fireEvent.click(screen.getByRole('button', { name: 'Results' }));
		expect(openResults).toHaveBeenCalledTimes(1);
	});

	it('hides the quick actions when the activity was not found', () => {
		render(
			<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-stage-activity-row">
				<ul>
					<StageActivityRow
						item={activityView('a1', { lookup: 'notFound' })}
						actions={[]}
						quickActions={[{ id: 'results', label: 'Results', onSelect: vi.fn() }]}
						onSelect={vi.fn()}
					/>
				</ul>
			</TranslationProvider>,
		);

		expect(screen.queryByRole('button', { name: 'Results' })).toBeNull();
	});
});
