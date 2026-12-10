import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ResearchLink, UNTESTED_RESEARCH_SCORE } from '@freedi/shared-types';
import type { ArgumentView, PartView, QuestionView, ResearchDocumentView, WordingView } from '@/lib/researchMode/viewTypes';
import DocumentQuestions from '../DocumentQuestions';
import FilteredParagraph from '../FilteredParagraph';
import ResearchModeProvider from '../ResearchModeProvider';
import ResearchWorkBar from '../ResearchWorkBar';

const t = (key: string) => key;
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock('@freedi/shared-i18n/next', () => ({ useTranslation: () => ({ t, currentLanguage: 'en' }) }));
jest.mock('@/components/shared/LoginModal', () => ({ __esModule: true, default: () => <p>login</p> }));
jest.mock('@/lib/utils/errorHandling', () => ({ logError: jest.fn() }));
const mockDraft = jest.fn();
jest.mock('@/lib/researchMode/askDraft', () => ({ askDraft: (...args: unknown[]) => mockDraft(...args) }));

const author = { isMine: false, authorName: 'Dana', authorNumber: 1 };
const carried: ArgumentView = {
  ...author, argumentId: 'k', parentId: 'o', text: 'Too vague', sourceUrl: null, chosen: 'critique', counted: 'critique',
  isScoring: false, isDeleted: false, validity: null, endorsements: 0, rejections: 0, myVote: null, createdAt: 1,
  isCarried: true, supersededBy: null, answers: null,
};
const question: QuestionView = { ...author, questionId: 'q', parentId: 'p', text: 'How measured?', answerIds: [], createdAt: 1 };
const part: PartView = {
  ...author, partId: 'm', link: ResearchLink.premise, text: 'It was measured', wordingIds: ['p', 'o'], validity: null,
  endorsements: 0, rejections: 0, myVote: null, notNeeded: 0, isMyNotNeeded: false, isNeeded: true, isFromAnswer: false,
  isInMyWording: false, wanted: null, wantedCount: 0, myWanted: null, arguments: [], createdAt: 1,
};
const consequence: PartView = { ...part, partId: 'c', link: ResearchLink.consequence, text: 'People leave', wanted: -1, wantedCount: 1 };
const current: WordingView = {
  ...author, wordingId: 'p', paragraphId: 'p', isCurrent: true, text: 'Text', improvesOn: null, score: UNTESTED_RESEARCH_SCORE,
  evaluators: 0, myEvaluation: null, createdAt: 1, note: null, replacedAt: null, arguments: [], questions: [question],
  parts: [part, consequence], answers: null,
};
const option: WordingView = {
  ...current, wordingId: 'o', isCurrent: false, text: 'Other text', improvesOn: 'p', arguments: [carried], questions: [],
  parts: [part], answers: null,
};
let view: ResearchDocumentView;
const calls: Array<[string, string, Record<string, unknown>]> = [];
let refusal: object | null;

beforeEach(() => {
  view = {
    documentId: 'd', writeBlock: null, isAdmin: false, canPropose: true, wordings: [current, option], earlier: [],
    documentQuestions: [], processNotes: [], replacements: [], following: null, myId: 'me',
  };
  calls.length = 0;
  refusal = null;
  window.sessionStorage.clear();
  window.localStorage.clear();
  mockDraft.mockReset();
  global.fetch = jest.fn(async (path: string, init?: RequestInit) => {
    const isRead = !init?.method;
    if (!isRead) calls.push([path, init?.method ?? '', JSON.parse(String(init?.body ?? '{}'))]);
    const body = path.startsWith('/api/comments') ? { comments: [] } : isRead ? view : (refusal ?? { argumentId: 'new' });

    return { ok: isRead || !refusal, status: isRead || !refusal ? 200 : 409, json: async () => body } as Response;
  }) as jest.Mock;
});

async function open(search: string): Promise<void> {
  window.history.replaceState(null, '', `/doc/d${search}`);
  render(
    <ResearchModeProvider documentId="d" isDocumentAdmin={false}>
      <ResearchWorkBar />
      <DocumentQuestions />
      <FilteredParagraph paragraphId="p" hasWordings><p>the paragraph</p></FilteredParagraph>
    </ResearchModeProvider>
  );
  await screen.findByRole('button', { name: /researchMode.show.all/ });
}
const button = (name: RegExp | string) => screen.getAllByRole('button', { name })[0];
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

it('asks about a sentence', async () => {
  await open('?wording=p');
  fireEvent.click(button('researchMode.ask'));
  type('researchMode.ask', 'Why?');
  fireEvent.click(button('Post'));
  await waitFor(() => expect(calls[0]).toEqual(['/api/research/arguments', 'POST', { parentId: 'p', text: 'Why?', link: 'question' }]));
});

it('a short answer becomes a sentence to edit, and a new wording', async () => {
  mockDraft.mockResolvedValue({ state: 'ready', texts: ['Text, by hand'] });
  await open('?question=q');
  fireEvent.click(button('researchMode.answer'));
  type('researchMode.answerShort', 'By hand');
  fireEvent.click(button('researchMode.answerContinue'));
  await screen.findByDisplayValue('Text, by hand');
  expect(mockDraft).toHaveBeenCalledWith('q', 'join', 'By hand');
  fireEvent.click(button('Post'));
  await waitFor(() => expect(calls[0][0]).toBe('/api/suggestions/p'));
  expect(calls[0][2]).toMatchObject({ suggestedContent: 'Text, by hand', improvesOn: 'p', answers: 'q', answerText: 'By hand' });
});

it('without the AI it joins plainly and says so; the same words lead to the wording that is here', async () => {
  mockDraft.mockResolvedValue({ state: 'failed' });
  await open('?question=q');
  fireEvent.click(button('researchMode.answer'));
  type('researchMode.answerShort', 'By hand');
  fireEvent.click(button('researchMode.answerContinue'));
  await screen.findByText('researchMode.answerPlain');
  expect(screen.getByDisplayValue('Text, By hand')).toBeTruthy();
  refusal = { existingId: 'o' };
  fireEvent.click(button('Post'));
  await screen.findByText(/researchMode.duplicateWording/);
  expect(screen.getByDisplayValue('Text, By hand')).toBeTruthy();
});

it('asks whether an old critique still applies, but not whoever wrote the new text', async () => {
  await open('?wording=o');
  fireEvent.click(button(/stillApplies.reject/));
  await waitFor(() => expect(calls[0][2]).toEqual({ vote: 'reject' }));
});

it('the proposer is told that others judge, and the critic can withdraw', async () => {
  view.wordings = [current, { ...option, isMine: true }];
  await open('?wording=o');
  expect(screen.getByText('researchMode.ownWordingCarried')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /stillApplies/ })).toBeNull();
});

it('the critic can withdraw it', async () => {
  view.wordings = [current, { ...option, arguments: [{ ...carried, isMine: true }] }];
  await open('?wording=o');
  fireEvent.click(button('researchMode.answersMe'));
  fireEvent.click(button('researchMode.answersMeYes'));
  await waitFor(() => expect(calls[0].slice(0, 2)).toEqual(['/api/research/arguments/k', 'DELETE']));
});

it('a part has one question with three answers', async () => {
  await open('?part=m&wording=o');
  const group = within(await screen.findByRole('group', { name: 'researchMode.partQuestion' }));
  fireEvent.click(group.getByRole('button', { name: /part.notNeeded/ }));
  await waitFor(() => expect(calls[0][2]).toEqual({ facet: 'notNeeded', wordingId: 'o' }));
  await waitFor(() => expect(group.getByRole('button', { name: /part.notTrue/ })).toHaveProperty('disabled', false));
  fireEvent.click(group.getByRole('button', { name: /part.notTrue/ }));
  await waitFor(() => expect(calls[1][2]).toEqual({ vote: 'reject', wordingId: 'o' }));
});

it('a consequence has two judgements, and bad ones stand together', async () => {
  await open('?part=c');
  expect(await screen.findByText('researchMode.group.bad')).toBeTruthy();
  fireEvent.click(button('researchMode.face.5'));
  await waitFor(() => expect(calls[0][2]).toEqual({ facet: 'wanted', vote: 1 }));
  await waitFor(() => expect(button(/will.true/)).toHaveProperty('disabled', false));
  fireEvent.click(button(/will.true/));
  await waitFor(() => expect(calls[1][2]).toMatchObject({ vote: 'endorse' }));
});

it('nothing the AI suggests is kept until the reader adds it', async () => {
  mockDraft.mockResolvedValue({ state: 'ready', texts: ['Claim one', 'It was measured.', 'Claim two'] });
  await open('?part=m&wording=p');
  fireEvent.click(button('researchMode.suggestAi'));
  await screen.findByDisplayValue('Claim one');
  // Already here
  expect(screen.queryByDisplayValue('It was measured.')).toBeNull();
  fireEvent.click(button('researchMode.suggestNo'));
  expect(calls).toEqual([]);
  fireEvent.click(button('researchMode.suggestAdd'));
  await waitFor(() => expect(calls[0][2]).toEqual({ parentId: 'p', text: 'Claim two', link: 'premise' }));
});

it('a blocked sentence says so and opens the part that failed', async () => {
  const score = { ...UNTESTED_RESEARCH_SCORE, blockedBy: ['m'] };
  view.wordings = [{ ...current, score }, option];
  await open('?wording=p');
  fireEvent.click(button('researchMode.blocked'));
  expect(await screen.findByText('It was measured')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /openQuestions/ })).toBeNull();
});

it('whoever may only read sees no way to write', async () => {
  view.writeBlock = 'readOnly';
  await open('?wording=p');
  expect(screen.queryByRole('button', { name: 'researchMode.ask' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'researchMode.answer' })).toBeNull();
  fireEvent.click(button(/place.hold/));
  expect(screen.queryByRole('button', { name: 'researchMode.addPart' })).toBeNull();
  expect(screen.queryByRole('button', { name: /part.true/ })).toBeNull();
});

it('an answered critique is marked, waits for nobody, and asks its critic nothing more', async () => {
  view.wordings = [current, { ...option, arguments: [{ ...carried, isMine: true, isAnswered: true }] }];
  await open('?wording=o');
  expect(screen.getByText('researchMode.answered')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'researchMode.answersMe' })).toBeNull();
});

it('a critique that stands invites what would solve it', async () => {
  const validity = { alpha: 5, beta: 2, stands: 0.9, modelVersion: 'v' };
  view.wordings = [current, { ...option, arguments: [{ ...carried, endorsements: 2, validity }] }];
  await open('?wording=o');
  fireEvent.click(button('researchMode.solve'));
  type('researchMode.proposeWording', 'Better text');
  fireEvent.click(button('Post'));
  await waitFor(() => expect(calls[0][2]).toMatchObject({ suggestedContent: 'Better text', improvesOn: 'o' }));
});

it('asks about the whole document and shows its answers', async () => {
  view.documentQuestions = [{ ...author, itemId: 'dq', text: 'Majority?', createdAt: 1 }];
  view.wordings = [current, option, { ...option, wordingId: 'a1', paragraphId: 'dq', text: 'Both', arguments: [], parts: [], improvesOn: null }];
  await open('?question=dq');
  expect(screen.getByText('Both')).toBeTruthy();
  fireEvent.click(button('researchMode.askDocument'));
  type('researchMode.askDocument', 'Who decides?');
  fireEvent.click(button('Post'));
  await waitFor(() => expect(calls[0]).toEqual(['/api/research/documents/d/items', 'POST', { text: 'Who decides?', link: 'question' }]));
});

it('after a thumb down offers one tool, once', async () => {
  view.wordings = [{ ...current, parts: [] }];
  await open('?wording=p');
  fireEvent.click(button('researchMode.against'));
  fireEvent.click(await screen.findByRole('button', { name: 'researchMode.lead.down' }));
  expect(await screen.findByLabelText('researchMode.addConsequence')).toBeTruthy();
  fireEvent.click(button('Cancel'));
  fireEvent.click(button('researchMode.for'));
  await waitFor(() => expect(calls).toHaveLength(2));
  expect(screen.queryByRole('button', { name: /lead.up/ })).toBeNull();
});

it('when nothing waits, the bar leads to a sentence without consequences', async () => {
  view.wordings = [{ ...current, parts: [], questions: [] }];
  await open('');
  fireEvent.click(button('researchMode.lead.next'));
  expect(await screen.findByText('researchMode.noConsequences')).toBeTruthy();
});

it('remarks about the process are read and written in the bar', async () => {
  view.processNotes = [{ ...author, itemId: 'n', text: 'Let us stop', createdAt: 1 }];
  await open('');
  fireEvent.click(button(/researchMode.process/));
  expect(screen.getByText('Let us stop')).toBeTruthy();
  fireEvent.click(button('researchMode.addProcess'));
  type('researchMode.addProcess', 'And check');
  fireEvent.click(button('Post'));
  await waitFor(() => expect(calls[0][2]).toEqual({ text: 'And check', link: 'note' }));
});
