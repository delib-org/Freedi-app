import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import type { ProcessStatus, StageState } from '@freedi/shared-types';
import Tag from '../Tag';

describe('Tag process modifiers', () => {
	afterEach(cleanup);

	it.each<[StageState, string]>([
		['planned', 'tag--stage-planned'],
		['open', 'tag--stage-open'],
		['closed', 'tag--stage-closed'],
		['skipped', 'tag--stage-skipped'],
	])('maps stage state %s to %s', (stageState, modifier) => {
		const { container } = render(<Tag stageState={stageState}>x</Tag>);

		expect(container.firstElementChild?.classList.contains(modifier)).toBe(true);
	});

	it.each<[ProcessStatus, string]>([
		['planning', 'tag--process-planning'],
		['running', 'tag--process-running'],
		['goalReached', 'tag--process-goal-reached'],
		['goalNotReached', 'tag--process-goal-not-reached'],
	])('maps process status %s to the kebab-case %s', (processStatus, modifier) => {
		const { container } = render(<Tag processStatus={processStatus}>x</Tag>);

		expect(container.firstElementChild?.classList.contains(modifier)).toBe(true);
	});

	it('adds no process or stage class by default', () => {
		const { container } = render(<Tag>x</Tag>);

		expect(container.firstElementChild?.className).not.toMatch(/tag--(stage|process)-/);
	});
});
