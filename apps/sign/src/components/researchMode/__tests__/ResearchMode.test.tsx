import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { UNTESTED_RESEARCH_SCORE } from '@freedi/shared-types';
import type { ResearchDocumentView } from '@/lib/researchMode/viewTypes';
import FilteredParagraph from '../FilteredParagraph';
import ResearchModeProvider from '../ResearchModeProvider';
import ResearchWorkBar from '../ResearchWorkBar';

const t = (key: string) => key;
const mockRefresh = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mockRefresh }) }));
jest.mock('@freedi/shared-i18n/next', () => ({ useTranslation: () => ({ t, currentLanguage: 'en' }) }));
jest.mock('@/components/shared/LoginModal', () => ({ __esModule: true, default: () => <p>login</p> }));
jest.mock('@/lib/utils/errorHandling', () => ({ logError: jest.fn() }));

const author = { isMine: false, authorName: 'Dana', authorNumber: 1 };
const argument = {
  ...author, argumentId: 'k1', parentId: 'p', text: 'Too vague', sourceUrl: 'https://example.com/a', chosen: 'critique' as const,
  counted: 'critique' as const, isScoring: false, isDeleted: false, validity: null, endorsements: 0, rejections: 0,
  myVote: null, createdAt: 1, isCarried: false, isAnswered: false, stoodBefore: false, supersededBy: null, answers: null,
};
const base: ResearchDocumentView = {
  documentId: 'd', writeBlock: null, isAdmin: false, canPropose: true,
  wordings: [{
    ...author, wordingId: 'p', paragraphId: 'p', isCurrent: true, text: '<b>Text</b>', improvesOn: null,
    score: { ...UNTESTED_RESEARCH_SCORE, pendingCount: 1 }, evaluators: 0, myEvaluation: null, createdAt: 1, note: null, replacedAt: null, questions: [], parts: [], answers: null, arguments: [argument],
  }, {
    ...author, wordingId: 'o', paragraphId: 'p', isCurrent: false, text: '<img src=x onerror=alert(1)>', improvesOn: 'p',
    score: UNTESTED_RESEARCH_SCORE, evaluators: 0, myEvaluation: null, createdAt: 2, note: null, replacedAt: null, questions: [], parts: [], answers: null, arguments: [],
  }],
  earlier: [], documentQuestions: [], processNotes: [], replacements: [], myId: 'me',
};
let view: ResearchDocumentView | null;
const calls: Array<[string, string, unknown]> = [];
let writeStatus = 200;

beforeEach(() => {
  view = base;
  calls.length = 0;
  window.sessionStorage.clear();
  writeStatus = 200;
  window.history.replaceState(null, '', '/doc/d');
  global.fetch = jest.fn(async (path: string, init?: RequestInit) => {
    const isRead = !init?.method;
    if (!isRead) calls.push([path, init?.method ?? '', init?.body ? JSON.parse(String(init.body)) : undefined]);
    const status = isRead ? (view ? 200 : 404) : writeStatus;
    const body = path.startsWith('/api/comments') ? { comments: [{ statementId: 'c', statement: 'Old comment', creatorId: 'me' }] } : isRead ? view : { argumentId: 'k2' };

    return { ok: status < 300, status, json: async () => body } as Response;
  }) as jest.Mock;
});

async function open(search = ''): Promise<void> {
  window.history.replaceState(null, '', `/doc/d${search}`);
  render(
    <ResearchModeProvider documentId="d" isDocumentAdmin={false}>
      <ResearchWorkBar />
      <FilteredParagraph paragraphId="p" hasWordings>
        <p>the paragraph</p>
      </FilteredParagraph>
    </ResearchModeProvider>,
  );
  if (view) await screen.findByRole('button', { name: /researchMode.show.all/ });
}
const button = (name: RegExp) => screen.getAllByRole('button', { name })[0];

describe('Research Mode on the document', () => {
  it('shows words first, numbers on request', async () => {
    await open('?paragraph=p');
    expect(screen.getAllByRole('button', { name: /researchMode.state.untested/ }).length).toBeGreaterThan(0);
    expect(screen.queryByText('researchMode.corroboration')).toBeNull();
    fireEvent.click(button(/showNumbers/));
    expect(screen.getByText('researchMode.corroboration')).toBeTruthy();
    // Untested: no 50% that would look like a finding
    expect(screen.queryByText('50%')).toBeNull();
  });

  it('opens in the address and closes with Back', async () => {
    await open();
    fireEvent.click(button(/researchMode.proposedWordings/));
    expect(window.location.search).toBe('?paragraph=p');
    window.history.back();
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('closes on a press elsewhere, but not while somebody is writing', async () => {
    await open('?wording=p');
    fireEvent.click(button(/researchMode.addArgument$/));
    fireEvent.click(document.body);
    await new Promise((done) => setTimeout(done, 20));
    expect(window.location.search).not.toBe('');
    fireEvent.click(button(/Cancel/));
    fireEvent.click(document.body);
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('shows a proposal as plain text', async () => {
    await open('?paragraph=p');
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
  });

  it('posts an argument only after a polarity is chosen', async () => {
    await open('?wording=p');
    fireEvent.click(button(/researchMode.addArgument$/));
    const form = document.querySelector('form') as HTMLFormElement;
    fireEvent.change(within(form).getByLabelText('researchMode.argument'), { target: { value: 'Because of this' } });
    const post = within(form).getByRole('button', { name: 'Post' }) as HTMLButtonElement;
    expect(post.disabled).toBe(true);
    fireEvent.click(within(form).getByLabelText('Critique'));
    fireEvent.click(post);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual(['/api/research/arguments', 'POST', { parentId: 'p', dialecticType: 'critique', text: 'Because of this', sourceUrl: '' }]);
  });

  it('keeps the text when the server refuses', async () => {
    writeStatus = 500;
    await open('?wording=p');
    fireEvent.click(button(/researchMode.addArgument$/));
    fireEvent.change(screen.getByLabelText('researchMode.argument'), { target: { value: 'Because of this' } });
    fireEvent.click(screen.getByLabelText('Strengthen'));
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    await waitFor(() => expect((screen.getByLabelText('researchMode.argument') as HTMLTextAreaElement).value).toBe('Because of this'));
  });

  it.each([['endorse', 'endorse'], ['reject', 'reject'], ['cannotJudge', 'cannotJudge']])('examines: %s', async (label, vote) => {
    await open('?argument=k1');
    fireEvent.click(button(new RegExp(`researchMode.${label}`)));
    await waitFor(() => expect(calls[0]).toEqual(['/api/research/arguments/k1/examination', 'POST', { vote }]));
  });

  it('the same answer again withdraws it', async () => {
    view = { ...base, wordings: [{ ...base.wordings[0], arguments: [{ ...argument, myVote: 1, endorsements: 1 }] }] };
    await open('?argument=k1');
    fireEvent.click(button(/researchMode.endorse/));
    await waitFor(() => expect(calls[0].slice(0, 2)).toEqual(['/api/research/arguments/k1/examination', 'DELETE']));
  });

  it('does not let an author examine their own argument', async () => {
    view = { ...base, wordings: [{ ...base.wordings[0], arguments: [{ ...argument, isMine: true }] }] };
    await open('?argument=k1');
    expect(screen.getByText('researchMode.ownArgument')).toBeTruthy();
    expect(screen.queryByText('researchMode.examineQuestion')).toBeNull();
  });

  it('evaluates and proposes an improvement', async () => {
    await open('?paragraph=p');
    fireEvent.click(button(/researchMode.for( |$)/));
    await waitFor(() => expect(calls[0]).toEqual(['/api/suggestion-evaluations/p', 'POST', { evaluation: 1 }]));
    fireEvent.click(button(/researchMode.proposeWording/));
    const area = screen.getByLabelText('researchMode.proposeWording');
    expect((area as HTMLTextAreaElement).value).toBe('Text');
    fireEvent.change(area, { target: { value: 'A clearer text' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(calls[1]).toEqual(['/api/suggestions/p', 'POST', { suggestedContent: 'A clearer text', originalContent: 'Text', documentId: 'd', improvesOn: 'p' }]));
  });

  it('proposes a wording straight from a closed paragraph', async () => {
    await open('');
    fireEvent.click(button(/researchMode.proposeWording/));
    expect(((await screen.findByLabelText('researchMode.proposeWording')) as HTMLTextAreaElement).value).toBe('Text');
  });

  it('a reader gets no write control, a guest is asked to sign in', async () => {
    view = { ...base, writeBlock: 'readOnly' };
    await open('?wording=p');
    expect(screen.queryByText('researchMode.addArgument')).toBeNull();
    expect(screen.queryByText('researchMode.evaluateQuestion')).toBeNull();
    expect(screen.queryByText('researchMode.proposeWording')).toBeNull();
  });

  it('a guest acts by signing in', async () => {
    view = { ...base, writeBlock: 'signIn' };
    await open('?argument=k1');
    fireEvent.click(button(/researchMode.endorse/));
    expect(screen.getByText('login')).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('old comments are notes', async () => {
    await open('?paragraph=p');
    expect(await screen.findByText('Old comment')).toBeTruthy();
  });

  it('says when the mode was turned off', async () => {
    view = null;
    await open();
    expect(await screen.findByText('researchMode.turnedOff')).toBeTruthy();
    expect(screen.getByText('the paragraph')).toBeTruthy();
  });

  it('a filter hides the paragraphs that do not match', async () => {
    await open('?show=mine');
    await waitFor(() => expect(screen.queryByText('the paragraph')).toBeNull());
  });

  it('keeps a draft over Escape and shows it again', async () => {
    await open('?wording=p');
    fireEvent.click(button(/researchMode.addArgument$/));
    const text = (): HTMLTextAreaElement => screen.getByLabelText('researchMode.argument') as HTMLTextAreaElement;
    fireEvent.change(text(), { target: { value: 'Half a thought' } });
    fireEvent.keyDown(text(), { key: 'Escape' });
    expect(screen.queryByLabelText('researchMode.argument')).toBeNull();
    fireEvent.click(button(/researchMode.addArgument$/));
    expect(text().value).toBe('Half a thought');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(button(/researchMode.addArgument$/));
    expect(text().value).toBe('');
  });

  it('says when a linked argument is gone', async () => {
    await open('?argument=gone');
    expect(screen.getByText('researchMode.noLongerAvailable')).toBeTruthy();
  });

  it('offers nothing to do under a deleted argument', async () => {
    const gone = { ...argument, isDeleted: true, text: '' };
    const reply = { ...argument, argumentId: 'k2', parentId: 'k1', text: 'Reply' };
    view = { ...base, wordings: [{ ...base.wordings[0], arguments: [gone, reply] }] };
    await open('?argument=k2');
    expect(screen.getByText('Reply')).toBeTruthy();
    expect(screen.queryByText('researchMode.examineQuestion')).toBeNull();
    expect(screen.queryByText('researchMode.addArgument')).toBeNull();
  });

  const replacement = {
    paragraphId: 'p', candidateId: 'o', blocks: [], probability: 0.95, certaintyNeeded: 0.9, days: 7, totalDays: 7,
    isClose: true, isEligible: true,
  };

  it('an admin confirms an eligible replacement in two steps', async () => {
    view = { ...base, isAdmin: true, replacements: [replacement] };
    await open('?paragraph=p');
    fireEvent.click(button(/researchMode.confirmReplacement$/));
    expect(calls).toEqual([]);
    fireEvent.click(button(/confirmReplacementYes/));
    await waitFor(() => expect(calls[0]).toEqual(['/api/research/paragraphs/p/replacement', 'POST', { wordingId: 'o' }]));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it('others see that it is eligible and cannot confirm', async () => {
    view = { ...base, replacements: [replacement] };
    await open('?paragraph=p');
    expect(screen.getAllByText('researchMode.eligible').length).toBeGreaterThan(0);
    expect(screen.queryByText('researchMode.confirmReplacement')).toBeNull();
  });

  it('says what stops it, linked to the arguments', async () => {
    view = { ...base, isAdmin: true, replacements: [{ ...replacement, isEligible: false, blocks: ['waitingCurrent'] }] };
    await open('?paragraph=p');
    expect(screen.getByText('researchMode.periodPaused')).toBeTruthy();
    fireEvent.click(button(/block.waitingCurrent/));
    expect(window.location.search).toContain('argument=k1');
  });

  it('says that a hardly tested current wording needs testing too', async () => {
    const unclear = { ...replacement, isEligible: false, isClose: false, probability: 0.8 };
    view = { ...base, replacements: [{ ...unclear, blocks: ['notClear'] }] };
    await open('?paragraph=p');
    fireEvent.click(button(/researchMode.testCurrent/));
    expect(window.location.search).toContain('wording=p');
  });

  it('does not ask to test the current wording when that is not what is missing', async () => {
    view = { ...base, replacements: [{ ...replacement, isEligible: false, blocks: ['waitingCurrent'] }] };
    await open('?paragraph=p');
    expect(screen.queryByText('researchMode.testCurrent')).toBeNull();
  });

  const sameView = (isAdmin: boolean, separatedFrom?: string[]): ResearchDocumentView => {
    const validity = { alpha: 2, beta: 2, stands: 0.5, modelVersion: 'x', groupId: 'k1' };
    const second = { ...argument, argumentId: 'k2', text: 'Said again', validity };
    const first = { ...argument, validity: separatedFrom ? { ...validity, groupId: undefined, separatedFrom } : validity };

    return { ...base, isAdmin, wordings: [{ ...base.wordings[0], arguments: [first, second] }] };
  };

  it('marks arguments that are counted together; only an admin separates them', async () => {
    view = sameView(false);
    await open('?argument=k1');
    expect(screen.getAllByRole('img', { name: 'researchMode.countedTogether' })[0].getAttribute('data-hint-more')).toContain('Said again');
    expect(screen.queryByRole('button', { name: 'researchMode.countSeparately' })).toBeNull();
  });

  it('an admin separates them, and can undo it', async () => {
    view = sameView(true);
    await open('?argument=k1');
    fireEvent.click(screen.getAllByRole('button', { name: 'researchMode.countSeparately' })[0]);
    await waitFor(() => expect(calls[0].slice(0, 2)).toEqual(['/api/research/arguments/k1/separation', 'POST']));
  });

  it('undoes a separation', async () => {
    view = sameView(true, ['k2']);
    await open('?argument=k1');
    fireEvent.click(screen.getByRole('button', { name: 'researchMode.countTogetherAgain' }));
    await waitFor(() => expect(calls[0].slice(0, 2)).toEqual(['/api/research/arguments/k1/separation', 'DELETE']));
  });

  it('shows an earlier wording without anything to do', async () => {
    const old = { ...base.wordings[0], isCurrent: false, replacedAt: 5 };
    view = { ...base, wordings: [{ ...base.wordings[1], isCurrent: true }], earlier: [old] };
    await open('?wording=p');
    expect(screen.getByText('Too vague')).toBeTruthy();
    expect(screen.queryByText('researchMode.examineQuestion')).toBeNull();
    expect(screen.getByRole('button', { name: 'researchMode.replaced' })).toBeTruthy();
  });

  it('lets a person delete their own old comment', async () => {
    await open('?paragraph=p');
    const note = (await screen.findByText('Old comment')).closest('li') as HTMLElement;
    fireEvent.click(within(note).getByText('Delete'));
    fireEvent.click(within(note).getByText('researchMode.confirmDelete'));
    await waitFor(() => expect(calls[0]).toEqual(['/api/comments/p', 'DELETE', { commentId: 'c' }]));
    await waitFor(() => expect(screen.queryByText('Old comment')).toBeNull());
  });

  it('explains the process until the reader closes it', async () => {
    await open();
    const how = screen.getByText('researchMode.howTitle').closest('details') as HTMLDetailsElement;
    expect(how.open).toBe(true);
    how.open = false;
    fireEvent(how, new Event('toggle'));
    expect(window.localStorage.getItem('researchMode.howHidden')).toBe('true');
    window.localStorage.clear();
  });

  it('names each argument by what it is about', async () => {
    const reply = { ...argument, argumentId: 'k2', parentId: 'k1', counted: 'strengthen' as const, chosen: 'strengthen' as const };
    view = { ...base, wordings: [{ ...base.wordings[0], arguments: [argument, reply] }] };
    await open('?argument=k1');
    expect(screen.getByRole('img', { name: 'researchMode.relation.critique.wording' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'researchMode.relation.strengthen.argument' })).toBeTruthy();
  });

  it('shows the answer the reader gave, and lets them change it', async () => {
    view = { ...base, wordings: [{ ...base.wordings[0], arguments: [{ ...argument, myVote: 1, endorsements: 1 }] }] };
    await open('?wording=p');
    expect(button(/researchMode.endorse/).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button(/researchMode.reject/));
    await waitFor(() => expect(calls[0]).toEqual(['/api/research/arguments/k1/examination', 'POST', { vote: 'reject' }]));
  });

  it('does not repeat the text the page shows above it', async () => {
    window.history.replaceState(null, '', '/doc/d?paragraph=p');
    render(
      <ResearchModeProvider documentId="d" isDocumentAdmin={false}>
        <FilteredParagraph paragraphId="p" hasWordings text="<b>Text</b>">
          <p>the paragraph</p>
        </FilteredParagraph>
      </ResearchModeProvider>,
    );
    expect(await screen.findByText('researchMode.textAbove')).toBeTruthy();
    expect(screen.queryByText('Text')).toBeNull();
  });

  it('a filter that matches nothing says so and leads back', async () => {
    await open('?show=mine');
    expect(await screen.findByText(/researchMode.noMatch/)).toBeTruthy();
    fireEvent.click(button(/showAllParagraphs/));
    expect(window.location.search).toBe('');
    expect(screen.getByText('the paragraph')).toBeTruthy();
  });

  it('explains an icon in a popup, and Escape closes only the popup', async () => {
    await open('?paragraph=p');
    fireEvent.click(button(/researchMode.state.untested/));
    expect(await screen.findByText('researchMode.stateMeaning.untested')).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByText('researchMode.stateMeaning.untested')).toBeNull();
    expect(window.location.search).toBe('?paragraph=p');
  });

  it('shows the two sides beside each other, each with its own arguments', async () => {
    const support = { ...argument, argumentId: 'k2', text: 'Clear enough', counted: 'strengthen' as const, chosen: 'strengthen' as const };
    view = { ...base, wordings: [{ ...base.wordings[0], arguments: [argument, support] }] };
    await open('?wording=p');
    expect(within(screen.getByRole('region', { name: 'Strengthen' })).getByText('Clear enough')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Critique' })).getByText('Too vague')).toBeTruthy();
  });
});
