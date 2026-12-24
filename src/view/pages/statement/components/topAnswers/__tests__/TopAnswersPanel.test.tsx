/**
 * Tests for Answer settings (TopAnswersPanel): the host's drawer for how a
 * question's answers are rated, ordered and marked. The translation mock
 * returns the key, so names below are i18n keys.
 */

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
	CutoffBy,
	EvaluationUI,
	ResultsBy,
	SortType,
	Statement,
	StatementType,
	evaluationType,
} from '@freedi/shared-types';
import { setBallotScopeToDB } from '@/controllers/db/vote/setBallotScope';
import TopAnswersPanel from '../TopAnswersPanel';
import {
	requestTopOptionsRecompute,
	setCutoffMethod,
	setCutoffValue,
	setRankBy,
	setResultsBy,
} from '@/controllers/db/statements/setTopAnswersSettings';
import { setParticipationMode, setRatingScale } from '@/controllers/db/evaluation/setEvaluation';
import { setStatementSettingToDB } from '@/controllers/db/statementSettings/setStatementSettings';

jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (text: string) => text, dir: 'ltr' }),
}));

// The reorder window pulls in Redux, the bulk loader and a portal; none of
// that is under test here. It reports whether the panel asked it to open.
jest.mock('../ManualOrderModal', () => ({
	__esModule: true,
	default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div>reorder window</div> : null),
}));

jest.mock('@/controllers/db/evaluation/setEvaluation', () => ({
	setRatingScale: jest.fn(),
	setParticipationMode: jest.fn(),
}));

jest.mock('@/controllers/db/statementSettings/setStatementSettings', () => ({
	setStatementSettingToDB: jest.fn(),
}));

jest.mock('@/controllers/db/vote/setBallotScope', () => ({
	setBallotScopeToDB: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/controllers/db/statements/setTopAnswersSettings', () => {
	const actual = jest.requireActual('@/controllers/db/statements/setTopAnswersSettings');

	return {
		...actual,
		setRankBy: jest.fn().mockResolvedValue(undefined),
		setManualOptionOrder: jest.fn().mockResolvedValue(undefined),
		setResultsBy: jest.fn().mockResolvedValue(undefined),
		setCutoffMethod: jest.fn().mockResolvedValue(undefined),
		setCutoffValue: jest.fn().mockResolvedValue(undefined),
		requestTopOptionsRecompute: jest.fn().mockResolvedValue(undefined),
	};
});

const mockSetRankBy = setRankBy as jest.Mock;
const mockSetResultsBy = setResultsBy as jest.Mock;
const mockSetCutoffMethod = setCutoffMethod as jest.Mock;
const mockSetCutoffValue = setCutoffValue as jest.Mock;
const mockRecompute = requestTopOptionsRecompute as jest.Mock;
const mockSetRatingScale = setRatingScale as jest.Mock;
const mockSetMode = setParticipationMode as jest.Mock;
const mockSetSetting = setStatementSettingToDB as jest.Mock;

function question(overrides: Partial<Statement> = {}): Statement {
	return {
		statementId: 'q-1',
		statementType: StatementType.question,
		statement: 'Where should the new park go?',
		resultsSettings: {
			resultsBy: ResultsBy.consensus,
			cutoffBy: CutoffBy.topOptions,
			numberOfResults: 5,
		},
		...overrides,
	} as Statement;
}

const votingQuestion = (overrides: Partial<Statement> = {}): Statement =>
	question({ evaluationSettings: { evaluationUI: EvaluationUI.voting }, ...overrides });

function openPanel(): void {
	fireEvent.click(screen.getByRole('button', { name: 'Answer settings' }));
}

function expectChosen(name: string): void {
	expect(screen.getByRole('radio', { name })).toHaveAttribute('aria-checked', 'true');
}

function expectNothingChosenIn(groupName: string): void {
	const group = screen.getByRole('radiogroup', { name: groupName });
	group.querySelectorAll('[role="radio"]').forEach((radio) => {
		expect(radio).toHaveAttribute('aria-checked', 'false');
	});
}

describe('TopAnswersPanel (Answer settings)', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		jest.useFakeTimers();
		localStorage.clear();
	});

	afterEach(() => {
		jest.runOnlyPendingTimers();
		jest.useRealTimers();
	});

	describe('the drawer', () => {
		it('opens from the handle and closes from the close button', () => {
			render(<TopAnswersPanel statement={question()} />);

			const handle = screen.getByRole('button', { name: 'Answer settings' });
			expect(handle).toHaveAttribute('aria-expanded', 'false');

			fireEvent.click(handle);
			expect(handle).toHaveAttribute('aria-expanded', 'true');

			fireEvent.click(screen.getByRole('button', { name: 'Close' }));
			expect(handle).toHaveAttribute('aria-expanded', 'false');
		});

		it('closes on Escape', () => {
			render(<TopAnswersPanel statement={question()} />);
			openPanel();

			fireEvent.keyDown(window, { key: 'Escape' });

			expect(screen.getByRole('button', { name: 'Answer settings' })).toHaveAttribute(
				'aria-expanded',
				'false',
			);
		});

		it('shows the three groups in the order of an answer’s life', () => {
			render(<TopAnswersPanel statement={question()} />);
			openPanel();

			const groups = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
			expect(groups).toEqual(['answerSettings.responding', 'answerSettings.order', 'Top answers']);
		});
	});

	describe('Responding', () => {
		it('offers rate and vote by name, marking rate by default', () => {
			render(<TopAnswersPanel statement={question()} />);
			openPanel();

			expectChosen('Rate ideas');
			expect(screen.getByRole('radio', { name: 'Vote for one' })).toHaveAttribute(
				'aria-checked',
				'false',
			);
			expect(screen.getByText('This changes the main screen everyone sees')).toBeInTheDocument();
		});

		it('switches to voting through setParticipationMode', () => {
			render(<TopAnswersPanel statement={question()} />);
			openPanel();

			fireEvent.click(screen.getByRole('radio', { name: 'Vote for one' }));

			expect(mockSetMode).toHaveBeenCalledWith(
				expect.objectContaining({ statementId: 'q-1' }),
				EvaluationUI.voting,
			);
		});

		it('names a mode set in Advanced settings rather than lighting a wrong one', () => {
			render(
				<TopAnswersPanel
					statement={question({ evaluationSettings: { evaluationUI: EvaluationUI.checkbox } })}
				/>,
			);
			openPanel();

			expectNothingChosenIn('How do participants respond?');
			expect(screen.getByText('Approve')).toBeInTheDocument();
			expect(
				screen.getByText('Rating scale is set automatically for this mode'),
			).toBeInTheDocument();
			expect(screen.queryByRole('radiogroup', { name: 'Rating scale' })).not.toBeInTheDocument();
		});

		it('offers only the rating scale on a statement that is not a question', () => {
			render(<TopAnswersPanel statement={question({ statementType: StatementType.option })} />);
			openPanel();

			expect(screen.queryByRole('radio', { name: 'Rate ideas' })).not.toBeInTheDocument();
			expect(screen.getByRole('radiogroup', { name: 'Rating scale' })).toBeInTheDocument();
		});

		describe('rating scale', () => {
			it('marks the scale the question uses', () => {
				render(
					<TopAnswersPanel
						statement={question({
							statementSettings: { evaluationType: evaluationType.singleLike },
						})}
					/>,
				);
				openPanel();

				expectChosen('Likes only');
			});

			it('defaults to agree/disagree and says what it is', () => {
				render(<TopAnswersPanel statement={question()} />);
				openPanel();

				expectChosen('Agree - Disagree');
				expect(
					screen.getByText('5 faces, from strongly against to strongly for (-1 to +1)'),
				).toBeInTheDocument();
			});

			it('tells the two range face sets apart by ratingMode', () => {
				render(
					<TopAnswersPanel
						statement={question({
							statementSettings: { evaluationType: evaluationType.range, ratingMode: 'reactions' },
						})}
					/>,
				);
				openPanel();

				expectChosen('Emoji reactions');
				expect(screen.getByRole('radio', { name: 'Agree - Disagree' })).toHaveAttribute(
					'aria-checked',
					'false',
				);
				expect(
					screen.getByText('Five positive steps from 0 to 1 — no disagree'),
				).toBeInTheDocument();
			});

			it('adds no line where the name says it all', () => {
				render(
					<TopAnswersPanel
						statement={question({
							statementSettings: { evaluationType: evaluationType.likeDislike },
						})}
					/>,
				);
				openPanel();

				expect(screen.queryByText(/faces|positive steps|Four steps/)).not.toBeInTheDocument();
			});

			it('writes through setRatingScale, which also refreshes the derived flag', () => {
				render(<TopAnswersPanel statement={question()} />);
				openPanel();

				fireEvent.click(screen.getByRole('radio', { name: 'Thumbs up or down' }));

				expect(mockSetRatingScale).toHaveBeenCalledWith(
					expect.objectContaining({ statementId: 'q-1' }),
					evaluationType.likeDislike,
				);
				// So a host who wanders off to thumbs and back still finds their faces.
				expect(mockSetSetting).not.toHaveBeenCalled();
			});

			it('picking emoji reactions sets both fields', () => {
				render(<TopAnswersPanel statement={question()} />);
				openPanel();

				fireEvent.click(screen.getByRole('radio', { name: 'Emoji reactions' }));

				expect(mockSetRatingScale).toHaveBeenCalledWith(expect.anything(), evaluationType.range);
				expect(mockSetSetting).toHaveBeenCalledWith(
					expect.objectContaining({ property: 'ratingMode', newValue: 'reactions' }),
				);
			});

			it('is not shown while voting, and neither is the "set automatically" line', () => {
				render(<TopAnswersPanel statement={votingQuestion()} />);
				openPanel();

				expect(screen.queryByRole('radiogroup', { name: 'Rating scale' })).not.toBeInTheDocument();
				expect(
					screen.queryByText('Rating scale is set automatically for this mode'),
				).not.toBeInTheDocument();
			});
		});

		describe('ballot', () => {
			it('shows the ballot only while voting', () => {
				const { rerender } = render(<TopAnswersPanel statement={question()} />);
				openPanel();

				expect(screen.queryByRole('radio', { name: 'ballot.all' })).not.toBeInTheDocument();

				rerender(<TopAnswersPanel statement={votingQuestion()} />);

				expectChosen('ballot.all');
			});

			it.each([
				['ballot.topOnly', 'top'],
				['Only options selected in the card-stack evaluation', 'positivelyEvaluated'],
			])('"%s" sets the ballot to %s', (name, scope) => {
				render(<TopAnswersPanel statement={votingQuestion()} />);
				openPanel();

				fireEvent.click(screen.getByRole('radio', { name }));

				expect(setBallotScopeToDB).toHaveBeenCalledWith(
					expect.objectContaining({ statementId: 'q-1' }),
					scope,
				);
			});

			it('lets participants add answers during the vote, writing both add flags', () => {
				render(<TopAnswersPanel statement={votingQuestion()} />);
				openPanel();

				fireEvent.click(screen.getByRole('switch', { name: 'Participants can add answers' }));

				['enableAddEvaluationOption', 'enableAddVotingOption'].forEach((property) =>
					expect(mockSetSetting).toHaveBeenCalledWith(
						expect.objectContaining({ property, newValue: true }),
					),
				);
			});
		});
	});

	describe('Order', () => {
		it('shows newest first when nothing is stored, as the list does, and writes nothing', () => {
			render(<TopAnswersPanel statement={question()} />);
			openPanel();

			expectChosen('Newest first');
			expect(screen.getByRole('radio', { name: 'By agreement' })).toHaveAttribute(
				'aria-checked',
				'false',
			);
			expect(mockSetRankBy).not.toHaveBeenCalled();
		});

		it('names a stored order it has no choice for and lights none', () => {
			render(
				<TopAnswersPanel
					statement={question({ statementSettings: { defaultSortType: SortType.mostUpdated } })}
				/>,
			);
			openPanel();

			expectNothingChosenIn('Answer order');
			expect(screen.getByText('Most updated')).toBeInTheDocument();
		});

		it('writes the chosen order', () => {
			render(<TopAnswersPanel statement={question()} />);
			openPanel();

			fireEvent.click(screen.getByRole('radio', { name: 'By average rating' }));

			expect(mockSetRankBy).toHaveBeenCalledWith('q-1', SortType.averageEvaluation);
		});

		it('opens the reorder window for Host’s order and writes nothing yet', () => {
			render(<TopAnswersPanel statement={question()} />);
			openPanel();

			fireEvent.click(screen.getByRole('radio', { name: "Host's order" }));

			expect(mockSetRankBy).not.toHaveBeenCalled();
			expect(screen.getByText('reorder window')).toBeInTheDocument();
		});

		it('with a saved Host’s order, offers to rearrange it and warns that another order deletes it', () => {
			render(
				<TopAnswersPanel
					statement={question({
						statementSettings: { defaultSortType: SortType.newest, manualOptionOrder: ['a', 'b'] },
					})}
				/>,
			);
			openPanel();

			expectChosen("Host's order");
			expect(screen.getByRole('button', { name: 'Reorder manually…' })).toBeInTheDocument();
			expect(screen.getByText('answerSettings.orderWillDelete')).toBeInTheDocument();
		});

		it('says the ballot does not use the order while voting', () => {
			render(<TopAnswersPanel statement={votingQuestion()} />);
			openPanel();

			expect(screen.getByText('answerSettings.orderNotInVote')).toBeInTheDocument();
		});
	});

	describe('Top answers', () => {
		it('marks the current metric and cutoff', () => {
			render(
				<TopAnswersPanel
					statement={question({
						resultsSettings: {
							resultsBy: ResultsBy.mostLiked,
							cutoffBy: CutoffBy.aboveThreshold,
							cutoffNumber: 3,
						},
					})}
				/>,
			);
			openPanel();

			expectChosen('Most liked');
			expectChosen('Above a score');
		});

		it('recomputes the top marks after a cutoff change', async () => {
			render(<TopAnswersPanel statement={question()} />);
			openPanel();

			await act(async () => {
				fireEvent.click(screen.getByRole('radio', { name: 'Above a score' }));
			});

			expect(mockSetCutoffMethod).toHaveBeenCalledWith(
				'q-1',
				expect.objectContaining({ resultsBy: ResultsBy.consensus }),
				CutoffBy.aboveThreshold,
			);
			expect(mockRecompute).toHaveBeenCalledWith('q-1');
		});

		it('recomputes after a metric change', async () => {
			render(<TopAnswersPanel statement={question()} />);
			openPanel();

			await act(async () => {
				fireEvent.click(screen.getByRole('radio', { name: 'Most liked' }));
			});

			expect(mockSetResultsBy).toHaveBeenCalledWith('q-1', expect.anything(), ResultsBy.mostLiked);
			expect(mockRecompute).toHaveBeenCalledWith('q-1');
		});

		it('debounces a slider drag into a single write', async () => {
			render(<TopAnswersPanel statement={question()} />);
			openPanel();

			const slider = screen.getByRole('slider', { name: 'Number of answers' });
			fireEvent.change(slider, { target: { value: '2' } });
			fireEvent.change(slider, { target: { value: '3' } });
			fireEvent.change(slider, { target: { value: '4' } });

			expect(mockSetCutoffValue).not.toHaveBeenCalled();

			await act(async () => {
				jest.runAllTimers();
			});

			expect(mockSetCutoffValue).toHaveBeenCalledTimes(1);
			expect(mockSetCutoffValue).toHaveBeenCalledWith('q-1', expect.anything(), 4);
		});

		it('shows agreement scores as whole numbers, stores them as a fraction', async () => {
			render(
				<TopAnswersPanel
					statement={question({
						resultsSettings: {
							resultsBy: ResultsBy.consensus,
							cutoffBy: CutoffBy.aboveThreshold,
							cutoffNumber: 0.5,
						},
					})}
				/>,
			);
			openPanel();

			expect(screen.getByText('50')).toBeInTheDocument();
			expect(screen.queryByText('50%')).not.toBeInTheDocument();

			fireEvent.change(screen.getByRole('slider', { name: 'Minimum score' }), {
				target: { value: '55' },
			});
			await act(async () => {
				jest.runAllTimers();
			});

			expect(mockSetCutoffValue).toHaveBeenCalledWith('q-1', expect.anything(), 0.55);
		});

		it('lights no cutoff and shows no slider when every answer counts', () => {
			render(
				<TopAnswersPanel
					statement={question({
						resultsSettings: { resultsBy: ResultsBy.consensus, cutoffBy: CutoffBy.all },
					})}
				/>,
			);
			openPanel();

			expectNothingChosenIn('Which answers count as top');
			expect(screen.queryByRole('slider')).not.toBeInTheDocument();
		});

		it('explains the ballot rule when only top answers go to the vote', () => {
			render(
				<TopAnswersPanel
					statement={votingQuestion({ statementSettings: { inVotingGetOnlyResults: true } })}
				/>,
			);
			openPanel();

			expect(screen.getByText('ballot.topOnlyHint')).toBeInTheDocument();
		});
	});
});
