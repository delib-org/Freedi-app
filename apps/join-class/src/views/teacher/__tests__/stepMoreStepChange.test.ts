import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/styles/console-vote-order.scss', () => ({}));
vi.mock('@/styles/console-vote-bar.scss', () => ({}));
vi.mock('../consoleActions', () => ({}));
vi.mock('../consoleConfirms', () => ({}));
vi.mock('../consoleState', () => ({ consoleState: { options: new Map() }, isBusy: () => false }));
vi.mock('../ConsoleSettings', () => ({ requestSettingsOpen: vi.fn() }));
vi.mock('../LessonMore', () => ({ LESSON_MORE_ID: 'lesson-more' }));
vi.mock('../registrationActions', () => ({}));
vi.mock('../ConfirmDialog', () => ({ askConfirm: vi.fn() }));
vi.mock('../voteScopeState', () => ({ voteScopeOf: vi.fn() }));

import { STEP_MORE_ID, closeStepMoreOnStepChange } from '../StepMore';
import { isDisclosureOpen, openDisclosure } from '../Disclosure';

describe('the step panel belongs to one step', () => {
	it('stays open while the step is the same', () => {
		closeStepMoreOnStepChange('vote');
		openDisclosure(STEP_MORE_ID);
		closeStepMoreOnStepChange('vote');
		expect(isDisclosureOpen(STEP_MORE_ID)).toBe(true);
	});

	it('closes when the lesson moves to another step, so it never hides the next button', () => {
		closeStepMoreOnStepChange('vote');
		openDisclosure(STEP_MORE_ID);
		closeStepMoreOnStepChange('summary');
		expect(isDisclosureOpen(STEP_MORE_ID)).toBe(false);
	});
});
