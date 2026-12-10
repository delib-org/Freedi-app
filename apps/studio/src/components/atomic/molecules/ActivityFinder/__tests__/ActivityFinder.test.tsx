import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import { StatementType, type Statement } from '@freedi/shared-types';
import type { LinkableQuestion } from '@/db/orgActivities';
import { choiceKey } from '../finderChoice';

const useLinkableQuestions = vi.fn();
const lookupQuestion = vi.fn();

vi.mock('@/db/orgActivities', () => ({
	useLinkableQuestions: (...args: unknown[]) => useLinkableQuestions(...args),
	lookupQuestion: (...args: unknown[]) => lookupQuestion(...args),
}));

import ActivityFinder, { type ActivityFinderProps } from '../ActivityFinder';

const BUDGET: LinkableQuestion = {
	statementId: 'q-budget',
	title: 'How should we spend the budget?',
	isTopLevel: true,
	createdAt: 200,
};
const HOUSING: LinkableQuestion = {
	statementId: 'q-housing',
	title: 'Housing survey',
	isTopLevel: false,
	createdAt: 100,
};

function question(id: string, text: string): Statement {
	return {
		statementId: id,
		statement: text,
		statementType: StatementType.question,
	} as Statement;
}

function renderFinder(props: Partial<ActivityFinderProps> = {}) {
	const onToggle = vi.fn();
	useLinkableQuestions.mockReturnValue({ data: [BUDGET, HOUSING], loading: false, error: null });
	const utils = render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-finder">
			<ActivityFinder
				userId="alice"
				hiddenIds={new Set()}
				selectedKeys={new Set()}
				onToggle={onToggle}
				{...props}
			/>
		</TranslationProvider>,
	);

	return { onToggle, ...utils };
}

const search = () => screen.getByRole('textbox', { name: /find a question/i });

describe('choiceKey', () => {
	it('is the id each callable is given', () => {
		expect(choiceKey({ kind: 'statement', statementId: 's1', title: 'T' })).toBe('s1');
		expect(choiceKey({ kind: 'survey', surveyId: 'sv1' })).toBe('sv1');
		expect(choiceKey({ kind: 'tableAssignment', tableAssignmentId: 't1' })).toBe('t1');
	});
});

describe('ActivityFinder', () => {
	beforeEach(() => {
		lookupQuestion.mockReset();
		useLinkableQuestions.mockReset();
	});
	afterEach(cleanup);

	it('lists what the person administers as options and marks activities', () => {
		renderFinder();

		expect(screen.getAllByRole('option')).toHaveLength(2);
		expect(screen.getByText('Activity')).toBeTruthy();
	});

	it('hides ids that are already placed', () => {
		renderFinder({ hiddenIds: new Set(['q-budget']) });

		expect(screen.getAllByRole('option')).toHaveLength(1);
		expect(screen.queryByText(BUDGET.title)).toBeNull();
	});

	it('narrows the list by the search word', () => {
		renderFinder();

		fireEvent.change(search(), { target: { value: 'housing' } });

		expect(screen.getAllByRole('option')).toHaveLength(1);
		expect(screen.getByText('Housing survey')).toBeTruthy();
	});

	it('reports a pressed row, and marks selected rows', () => {
		const { onToggle } = renderFinder({ selectedKeys: new Set(['q-housing']) });

		fireEvent.click(screen.getByRole('option', { name: /budget/i }));
		expect(onToggle).toHaveBeenCalledWith({
			kind: 'statement',
			statementId: 'q-budget',
			title: BUDGET.title,
		});
		expect(screen.getByRole('option', { name: /housing/i }).getAttribute('aria-selected')).toBe(
			'true',
		);
	});

	it('says there is nothing to add when the list is empty', () => {
		useLinkableQuestions.mockReturnValue({ data: [], loading: false, error: null });
		renderFinder({ hiddenIds: new Set(['q-budget', 'q-housing']) });

		expect(screen.getByText('Nothing to add')).toBeTruthy();
	});

	it('does not look up an id that is already a row', () => {
		renderFinder();

		fireEvent.change(search(), { target: { value: 'q-budget' } });

		expect(lookupQuestion).not.toHaveBeenCalled();
	});

	it('looks up a pasted id and offers it as a "By link" row', async () => {
		lookupQuestion.mockResolvedValue(question('Xk29ZmQ4pLv7RtN1sWbC', 'A colleague question'));
		const { onToggle } = renderFinder();

		fireEvent.change(search(), { target: { value: 'Xk29ZmQ4pLv7RtN1sWbC' } });
		const row = await screen.findByRole('button', { name: /colleague question/i });
		expect(screen.getByText('By link')).toBeTruthy();

		fireEvent.click(row);
		expect(onToggle).toHaveBeenCalledWith({
			kind: 'statement',
			statementId: 'Xk29ZmQ4pLv7RtN1sWbC',
			title: 'A colleague question',
		});
	});

	it('says so when a pasted id matches no question', async () => {
		lookupQuestion.mockResolvedValue(null);
		renderFinder();

		fireEvent.change(search(), { target: { value: 'q-missing' } });

		expect(await screen.findByText(/No question with that ID/)).toBeTruthy();
	});

	it('does not accept a statement the acceptance test refuses', async () => {
		lookupQuestion.mockResolvedValue({
			statementId: 'Ab29ZmQ4pLv7RtN1sWbC',
			statement: 'An option',
			statementType: StatementType.option,
		});
		renderFinder();

		fireEvent.change(search(), { target: { value: 'Ab29ZmQ4pLv7RtN1sWbC' } });

		expect(await screen.findByText(/No question with that ID/)).toBeTruthy();
	});

	it('says an id that is already placed is already on the board', () => {
		renderFinder({ hiddenIds: new Set(['q-placed']) });

		fireEvent.change(search(), { target: { value: 'q-placed' } });

		expect(screen.getByText('That question is already on this board.')).toBeTruthy();
		expect(lookupQuestion).not.toHaveBeenCalled();
	});

	it('resolves several pasted ids at once', async () => {
		lookupQuestion.mockImplementation(async (id: string) => question(id, `Title of ${id}`));
		renderFinder();

		fireEvent.change(search(), { target: { value: 'Xk29ZmQ4pLv7RtN1sWbC Bq29ZmQ4pLv7RtN1sWbD' } });

		await waitFor(() => {
			expect(screen.getByRole('button', { name: /Title of Xk29ZmQ4pLv7RtN1sWbC/ })).toBeTruthy();
			expect(screen.getByRole('button', { name: /Title of Bq29ZmQ4pLv7RtN1sWbD/ })).toBeTruthy();
		});
	});

	it('offers a pasted survey link and a Tables link as rows', () => {
		const { onToggle } = renderFinder();

		fireEvent.change(search(), {
			target: {
				value:
					'https://mc.wizcol.com/s/survey_1712345678901_a1b2c3d https://tables.wizcol.com/host/sessions/Tb29ZmQ4pLv7RtN1sWbC',
			},
		});

		fireEvent.click(screen.getByRole('button', { name: /Crowd survey/ }));
		expect(onToggle).toHaveBeenCalledWith({
			kind: 'survey',
			surveyId: 'survey_1712345678901_a1b2c3d',
		});

		fireEvent.click(screen.getByRole('button', { name: /Table registration/ }));
		expect(onToggle).toHaveBeenCalledWith({
			kind: 'tableAssignment',
			tableAssignmentId: 'Tb29ZmQ4pLv7RtN1sWbC',
		});
	});

	it('shows only the kinds it was told to', () => {
		renderFinder({ kinds: ['statement'] });

		fireEvent.change(search(), {
			target: { value: 'https://tables.wizcol.com/host/sessions/Tb29ZmQ4pLv7RtN1sWbC' },
		});

		expect(screen.queryByRole('button', { name: /Table registration/ })).toBeNull();
	});

	it('applies the list filter', () => {
		renderFinder({ listFilter: (candidate) => candidate.isTopLevel });

		expect(screen.getAllByRole('option')).toHaveLength(1);
	});

	it('disables every row while disabled', () => {
		renderFinder({ disabled: true });

		screen.getAllByRole('option').forEach((option) => {
			expect((option as HTMLButtonElement).disabled).toBe(true);
		});
	});

	describe('groups', () => {
		const DOC: LinkableQuestion = {
			statementId: 'd-charter',
			title: 'The charter',
			isTopLevel: true,
			createdAt: 150,
			isDocument: true,
		};

		it('lists pinned (removed from this process) first, then documents, then questions', () => {
			useLinkableQuestions.mockReturnValue({
				data: [BUDGET, DOC, HOUSING],
				loading: false,
				error: null,
			});
			render(
				<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-finder">
					<ActivityFinder
						userId="alice"
						hiddenIds={new Set()}
						selectedKeys={new Set()}
						onToggle={vi.fn()}
						includeDocuments
						pinnedIds={new Set(['q-housing'])}
					/>
				</TranslationProvider>,
			);
			const lists = screen.getAllByRole('listbox').map((l) => l.getAttribute('aria-label'));

			expect(lists).toEqual([
				'Removed from this process',
				'Documents you administer',
				'Your questions',
			]);
			expect(useLinkableQuestions).toHaveBeenLastCalledWith('alice', { includeDocuments: true });
		});

		it('keeps the single list and no documents when nothing extra is asked for', () => {
			renderFinder();

			expect(screen.getAllByRole('listbox')).toHaveLength(1);
			expect(useLinkableQuestions).toHaveBeenLastCalledWith('alice', { includeDocuments: false });
		});
	});
});
