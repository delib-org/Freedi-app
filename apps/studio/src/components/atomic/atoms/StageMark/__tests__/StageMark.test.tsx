import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import type { StageState } from '@freedi/shared-types';
import StageMark from '../StageMark';

function renderMark(props: React.ComponentProps<typeof StageMark>) {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-stage-mark">
			<StageMark {...props} />
		</TranslationProvider>,
	);
}

describe('StageMark', () => {
	afterEach(cleanup);

	it.each<[StageState, string]>([
		['planned', 'stage-mark--planned'],
		['open', 'stage-mark--open'],
		['closed', 'stage-mark--closed'],
		['skipped', 'stage-mark--skipped'],
	])('uses the %s modifier', (state, modifier) => {
		renderMark({ state });

		expect(screen.getByRole('img').classList.contains(modifier)).toBe(true);
	});

	it('names the state, so it is never colour-only', () => {
		renderMark({ state: 'closed' });

		expect(screen.getByRole('img').getAttribute('aria-label')).toBeTruthy();
	});

	it('shows a tick for closed and a skip mark for skipped, nothing for planned and open', () => {
		const closed = renderMark({ state: 'closed' });
		expect(closed.container.textContent).toBe('✓');
		cleanup();

		const skipped = renderMark({ state: 'skipped' });
		expect(skipped.container.textContent).toBe('⤼');
		cleanup();

		expect(renderMark({ state: 'planned' }).container.textContent).toBe('');
		cleanup();
		expect(renderMark({ state: 'open' }).container.textContent).toBe('');
	});

	it('supports the large size and the current ring', () => {
		renderMark({ state: 'open', size: 'large', current: true });
		const mark = screen.getByRole('img');

		expect(mark.classList.contains('stage-mark--large')).toBe(true);
		expect(mark.classList.contains('stage-mark--current')).toBe(true);
	});
});
