import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { UNTESTED_RESEARCH_SCORE } from '@freedi/shared-types';
import type { ResearchDocumentView } from '@/lib/researchMode/viewTypes';
import FilteredParagraph from '../FilteredParagraph';
import ResearchModeProvider from '../ResearchModeProvider';
import ResearchWorkBar from '../ResearchWorkBar';

const t = (key: string) => key;
jest.mock('@freedi/shared-i18n/next', () => ({ useTranslation: () => ({ t }) }));
jest.mock('@/components/shared/LoginModal', () => ({ __esModule: true, default: () => <p>login</p> }));
jest.mock('@/lib/utils/errorHandling', () => ({ logError: jest.fn() }));

const author = { isMine: false, authorName: 'Dana', authorNumber: 1 };
const argument = {
  ...author, argumentId: 'k1', parentId: 'p', text: 'Too vague', sourceUrl: 'https://example.com/a', chosen: 'critique' as const,
  counted: 'critique' as const, isScoring: false, isDeleted: false, validity: null, endorsements: 0, rejections: 0,
  myVote: null, createdAt: 1,
};
const base: ResearchDocumentView = {
  documentId: 'd', writeBlock: null, isAdmin: false, canPropose: true,
  wordings: [{
    ...author, wordingId: 'p', paragraphId: 'p', isCurrent: true, text: '<b>Text</b>', improvesOn: null,
    score: { ...UNTESTED_RESEARCH_SCORE, pendingCount: 1 }, evaluators: 0, myEvaluation: null, createdAt: 1, arguments: [argument],
  }, {
    ...author, wordingId: 'o', paragraphId: 'p', isCurrent: false, text: '<img src=x onerror=alert(1)>', improvesOn: 'p',
    score: UNTESTED_RESEARCH_SCORE, evaluators: 0, myEvaluation: null, createdAt: 2, arguments: [],
  }],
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
    const body = path.startsWith('/api/comments') ? { comments: [{ statementId: 'c', statement: 'Old comment' }] } : isRead ? view : { argumentId: 'k2' };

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
  if (view) await screen.findByText(/researchMode.show.all/);
}
const button = (name: RegExp) => screen.getAllByRole('button', { name })[0];

describe('Research Mode on the document', () => {
  it('shows words first, numbers on request', async () => {
    await open('?paragraph=p');
    expect(screen.getAllByText('researchMode.state.untested').length).toBeGreaterThan(0);
    expect(screen.queryByText('researchMode.corroboration')).toBeNull();
    fireEvent.click(button(/showNumbers/));
    expect(screen.getByText('researchMode.corroboration')).toBeTruthy();
    // Untested: no 50% that would look like a finding
    expect(screen.queryByText('50%')).toBeNull();
  });

  it('opens in the address and closes with Back', async () => {
    await open();
    fireEvent.click(button(/researchMode.wordings/));
    expect(window.location.search).toBe('?paragraph=p');
    window.history.back();
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('shows a proposal as plain text', async () => {
    await open('?paragraph=p');
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
  });

  it('posts an argument only after a polarity is chosen', async () => {
    await open('?wording=p');
    fireEvent.click(button(/researchMode.addArgument/));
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
    fireEvent.click(button(/researchMode.addArgument/));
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
    fireEvent.click(button(/researchMode.for$/));
    await waitFor(() => expect(calls[0]).toEqual(['/api/suggestion-evaluations/p', 'POST', { evaluation: 1 }]));
    fireEvent.click(button(/researchMode.improveWording/));
    const area = screen.getByLabelText('researchMode.proposeWording');
    expect((area as HTMLTextAreaElement).value).toBe('Text');
    fireEvent.change(area, { target: { value: 'A clearer text' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(calls[1]).toEqual(['/api/suggestions/p', 'POST', { suggestedContent: 'A clearer text', originalContent: 'Text', documentId: 'd', improvesOn: 'p' }]));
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
    fireEvent.click(button(/researchMode.addArgument/));
    const text = (): HTMLTextAreaElement => screen.getByLabelText('researchMode.argument') as HTMLTextAreaElement;
    fireEvent.change(text(), { target: { value: 'Half a thought' } });
    fireEvent.keyDown(text(), { key: 'Escape' });
    expect(screen.queryByLabelText('researchMode.argument')).toBeNull();
    fireEvent.click(button(/researchMode.addArgument/));
    expect(text().value).toBe('Half a thought');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(button(/researchMode.addArgument/));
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
});
