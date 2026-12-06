import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import type { StudioProcessResolvedRef } from '@freedi/shared-types';
import { makeProcess, makeStage, statementRef } from './fixtures';

const resolveRef = vi.fn();
const linkActivity = vi.fn();
let finderToggle: (choice: {
	kind: 'statement';
	statementId: string;
	title: string;
	tool?: 'join' | 'main';
}) => void = () => undefined;

vi.mock('@/db/processFunctions', () => ({
	studioProcessResolveRef: (...args: unknown[]) => resolveRef(...args),
	studioProcessLinkActivity: (...args: unknown[]) => linkActivity(...args),
}));
vi.mock('@/components/atomic/molecules/ActivityFinder', () => ({
	choiceKey: (c: { statementId?: string }) => c.statementId ?? '',
	choiceTool: (c: { tool?: string }) => c.tool,
	ActivityFinder: ({ onToggle }: { onToggle: typeof finderToggle }) => {
		finderToggle = onToggle;

		return <div data-testid="finder" />;
	},
}));
vi.mock('../../_activity/ModalFrame', () => ({
	default: ({
		children,
		footer,
		title,
	}: {
		children: React.ReactNode;
		footer: React.ReactNode;
		title: string;
	}) => (
		<div role="dialog" aria-label={title}>
			{children}
			{footer}
		</div>
	),
}));

import LinkActivityStep from '../LinkActivityStep';

function answer(id: string, overrides: Partial<StudioProcessResolvedRef> = {}) {
	return {
		kind: 'statement' as const,
		activityId: id,
		title: `Title ${id}`,
		tool: 'join' as const,
		allowed: true,
		...overrides,
	};
}

const STAGE = makeStage('stage-one');
const OTHER = makeStage('stage-two', { activities: [statementRef('moved')] });

function renderStep() {
	const onLinked = vi.fn();
	render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-link">
			<LinkActivityStep
				orgId="org-1"
				userId="u1"
				process={makeProcess([STAGE, OTHER])}
				stage={STAGE}
				labelSuggestions={[]}
				onClose={vi.fn()}
				onLinked={onLinked}
			/>
		</TranslationProvider>,
	);

	return { onLinked };
}

async function choose(ids: string[]) {
	for (const id of ids) {
		act(() => finderToggle({ kind: 'statement', statementId: id, title: `Title ${id}` }));
	}
	await waitFor(() => expect(resolveRef).toHaveBeenCalled());
}

describe('LinkActivityStep', () => {
	beforeEach(() => {
		resolveRef.mockReset();
		linkActivity.mockReset();
		linkActivity.mockResolvedValue({ activityIds: [], version: 2 });
		resolveRef.mockImplementation(async ({ refs }: { refs: { id: string }[] }) => ({
			items: refs.map((ref) => answer(ref.id)),
		}));
	});
	afterEach(cleanup);

	it('says an activity was not found, in plain words, and keeps the button off', async () => {
		resolveRef.mockResolvedValue({ items: [answer('x', { allowed: false, reason: 'not-found' })] });
		renderStep();
		await choose(['x']);

		expect(await screen.findByText(/We could not find that activity/)).toBeTruthy();
		expect(
			(screen.getByRole('button', { name: 'Link activity' }) as HTMLButtonElement).disabled,
		).toBe(true);
	});

	it.each([
		['not-in-organization', /another organization/],
		['not-teacher', /lesson’s own teacher/],
		['not-host', /host of that registration/],
		['no-questions', /no title or questions/],
	])('names the reason %s', async (reason, text) => {
		resolveRef.mockResolvedValue({ items: [answer('x', { allowed: false, reason })] });
		renderStep();
		await choose(['x']);

		expect(await screen.findByText(text)).toBeTruthy();
	});

	it('accepts a set of mixed tools and links it in one call (the server adds the tools)', async () => {
		resolveRef.mockResolvedValue({
			items: [answer('a'), answer('b', { tool: 'tables', title: 'The registration' })],
		});
		const { onLinked } = renderStep();
		await choose(['a', 'b']);
		await screen.findByText('Title a');
		fireEvent.click(screen.getByRole('button', { name: 'Link 2 activities' }));

		await waitFor(() => expect(onLinked).toHaveBeenCalledWith(2));
		expect(linkActivity).toHaveBeenCalledTimes(1);
		expect(screen.queryByText(/different kind of activity/)).toBeNull();
	});

	it('links an activity of another tool into an empty stage without setting a tool first', async () => {
		resolveRef.mockResolvedValue({ items: [answer('d', { tool: 'sign' })] });
		const { onLinked } = renderStep();
		await choose(['d']);
		await screen.findByText('Title d');
		fireEvent.click(screen.getByRole('button', { name: 'Link activity' }));

		await waitFor(() => expect(onLinked).toHaveBeenCalledWith(1));
	});

	it('sends the tool hint of a pasted link', async () => {
		resolveRef.mockImplementation(async ({ refs }: { refs: { id: string }[] }) => ({
			items: refs.map((ref) => answer(ref.id)),
		}));
		const { onLinked } = renderStep();
		act(() => finderToggle({ kind: 'statement', statementId: 'old', title: 'Old', tool: 'join' }));
		await waitFor(() => expect(resolveRef).toHaveBeenCalled());
		await screen.findByText('Title old');
		expect(resolveRef.mock.calls[0][0]).toMatchObject({ refs: [{ id: 'old', tool: 'join' }] });
		fireEvent.click(screen.getByRole('button', { name: 'Link activity' }));

		await waitFor(() => expect(onLinked).toHaveBeenCalledWith(1));
		expect(linkActivity.mock.calls[0][0]).toMatchObject({ refs: [{ id: 'old', tool: 'join' }] });
	});

	it('asks before moving an activity that is in another stage, then moves it', async () => {
		resolveRef.mockResolvedValue({ items: [answer('moved')] });
		renderStep();
		await choose(['moved']);
		expect(await screen.findByText(/is in “Name of stage-two”/)).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: 'Link activity' }));
		expect(linkActivity).not.toHaveBeenCalled();
		fireEvent.click(await screen.findByRole('button', { name: 'Move to this stage' }));

		await waitFor(() =>
			expect(linkActivity).toHaveBeenCalledWith(expect.objectContaining({ move: true })),
		);
	});

	it('offers the move when the server says already-exists', async () => {
		linkActivity.mockRejectedValueOnce({
			code: 'functions/already-exists',
			details: { stageId: 'stage-two', activityId: 'a' },
		});
		renderStep();
		await choose(['a']);
		await screen.findByText('Title a');
		fireEvent.click(screen.getByRole('button', { name: 'Link activity' }));

		expect(await screen.findByText(/Move it to this stage/)).toBeTruthy();
	});

	it('takes twelve links from one paste and sends the labels in one call', async () => {
		const ids = Array.from({ length: 12 }, (_, i) => `t${i + 1}`);
		renderStep();
		await choose(ids);
		await screen.findAllByText(/^Title t/);
		const fields = screen.getAllByLabelText('Label');
		expect(fields).toHaveLength(12);
		fields.forEach((field, index) =>
			fireEvent.change(field, { target: { value: `Table ${index + 1}` } }),
		);
		fireEvent.click(screen.getByRole('button', { name: 'Link 12 activities' }));

		await waitFor(() => expect(linkActivity).toHaveBeenCalledTimes(1));
		const { refs } = linkActivity.mock.calls[0][0] as { refs: { id: string; label?: string }[] };
		expect(refs).toHaveLength(12);
		expect(refs[0]).toMatchObject({ id: 't1', label: 'Table 1' });
		expect(refs[11]).toMatchObject({ id: 't12', label: 'Table 12' });
	});

	it('Enter in a label moves to the next row', async () => {
		renderStep();
		await choose(['a', 'b']);
		await screen.findByText('Title b');
		const [first, second] = screen.getAllByLabelText('Label');
		fireEvent.keyDown(first, { key: 'Enter' });

		expect(document.activeElement).toBe(second);
	});
});
