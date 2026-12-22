import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import { ProcessPicture } from '..';

function renderPicture(language: LanguagesEnum) {
	return render(
		<TranslationProvider initialLanguage={language} storageKey={`test-picture-${language}`}>
			<ProcessPicture />
		</TranslationProvider>,
	);
}

describe('ProcessPicture', () => {
	afterEach(cleanup);

	it('pairs each stage with its activity and ends at the goal', () => {
		renderPicture(LanguagesEnum.en);
		const rows = within(screen.getByRole('table', { name: 'For example' })).getAllByRole('row');

		expect(rows.map((row) => row.textContent)).toEqual([
			'StagesActivities',
			'CollectCrowd survey',
			'ConvergeLive session',
			'DecideDocument',
			'⚑Goal: Agreed pool rules',
		]);
	});

	it.each(Object.values(LanguagesEnum))('shows no raw key in %s', (language) => {
		const { container } = renderPicture(language);

		expect(container.textContent).not.toMatch(/process\.purpose/);
	});

	it('has nothing to press', () => {
		renderPicture(LanguagesEnum.en);

		expect(screen.queryByRole('button')).toBeNull();
		expect(screen.queryByRole('link')).toBeNull();
	});
});
