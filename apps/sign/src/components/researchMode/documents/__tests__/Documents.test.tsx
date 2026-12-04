import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { FamilyDocumentView, FamilyView } from '@/types/documentFamily';
import DocumentEvaluation from '../DocumentEvaluation';
import DraftBar from '../DraftBar';
import FamilyLine from '../FamilyLine';
import SuggestDocumentDialog from '../SuggestDocumentDialog';

const t = (key: string) => key;
const mockPush = jest.fn();
const mockAskDraft = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }), notFound: jest.fn() }));
jest.mock('@freedi/shared-i18n/next', () => ({ useTranslation: () => ({ t, currentLanguage: 'en' }) }));
jest.mock('@/lib/utils/errorHandling', () => ({ logError: jest.fn() }));
jest.mock('@/lib/researchMode/askDraft', () => ({ askDraft: (...args: unknown[]) => mockAskDraft(...args) }));

const documentOf = (documentId: string, extra: Partial<FamilyDocumentView> = {}): FamilyDocumentView => ({
  documentId,
  title: `Title ${documentId}`,
  excerpt: 'The first lines',
  createdAt: 1,
  isFirst: documentId === 'd1',
  isDraft: false,
  isMine: false,
  authorName: null,
  authorNumber: 1,
  score: 0,
  evaluatorCount: 0,
  myEvaluation: null,
  ...extra,
});

const familyOf = (extra: Partial<FamilyView> = {}): FamilyView => ({
  questionId: 'q',
  questionText: 'How should we share the water?',
  questionState: 'ready',
  firstDocumentId: 'd1',
  firstTitle: 'Title d1',
  documents: [documentOf('d1')],
  left: 3,
  scale: 'faces',
  mayWrite: true,
  ...extra,
});

let family: FamilyView;
const writes: Array<[string, string, unknown]> = [];

beforeEach(() => {
  family = familyOf();
  writes.length = 0;
  mockPush.mockClear();
  mockAskDraft.mockReset();
  global.fetch = jest.fn(async (path: string, init?: RequestInit) => {
    if (init?.method) {
      writes.push([path, init.method, init.body ? JSON.parse(String(init.body)) : undefined]);

      return { ok: true, status: 200, json: async () => ({ success: true, documentId: 'new' }) } as Response;
    }

    return { ok: true, status: 200, json: async () => family } as Response;
  }) as jest.Mock;
});

describe('FamilyLine', () => {
  it('with one document, leads only to the main app: the document and its question', async () => {
    render(<FamilyLine documentId="d1" />);
    const document = await screen.findByRole('link', { name: 'researchMode.docs.openDocInMain' });
    expect(document.getAttribute('href')).toMatch(/\/statement\/d1$/);
    expect(screen.getByRole('link', { name: 'researchMode.docs.openInMain' }).getAttribute('href')).toMatch(/\/statement\/q$/);
    expect(screen.queryByText('How should we share the water?')).toBeNull();
    expect(screen.queryByRole('link', { name: 'researchMode.docs.all' })).toBeNull();
  });

  it('on a draft, does not lead to the main app', async () => {
    family = familyOf({ documents: [documentOf('d1', { isDraft: true, isMine: true })] });
    render(<FamilyLine documentId="d1" />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows the question and leads to all documents when there are two', async () => {
    family = familyOf({ documents: [documentOf('d1'), documentOf('d2')] });
    render(<FamilyLine documentId="d1" />);
    const link = await screen.findByRole('link', { name: 'researchMode.docs.all' });
    expect(link.getAttribute('href')).toBe('/documents/q?from=d1');
    expect(screen.getByText('How should we share the water?')).toBeTruthy();
    const main = screen.getByRole('link', { name: 'researchMode.docs.openInMain' });
    expect(main.getAttribute('href')).toMatch(/\/statement\/q$/);
  });
});

describe('SuggestDocumentDialog', () => {
  it('skips the question when it has words, and does not send one', async () => {
    render(<SuggestDocumentDialog documentId="d1" onClose={jest.fn()} />);
    const title = await screen.findByRole('textbox', { name: 'researchMode.docs.title' });
    expect(screen.queryByText('researchMode.docs.wordQuestion')).toBeNull();
    expect(mockAskDraft).not.toHaveBeenCalled();
    fireEvent.change(title, { target: { value: 'Another way' } });
    fireEvent.click(screen.getByRole('button', { name: 'researchMode.docs.continue' }));
    fireEvent.click(await screen.findByRole('radio', { name: /researchMode.docs.startEmpty/ }));
    fireEvent.click(screen.getByRole('button', { name: 'researchMode.docs.create' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/doc/new/admin/editor'));
    expect(writes).toEqual([['/api/research/documents/d1/family', 'POST', { title: 'Another way', start: 'empty' }]]);
  });

  it('asks for the question first when it needs words, with the AI draft in the field', async () => {
    family = familyOf({ questionState: 'needs-wording', questionText: 'Title d1' });
    mockAskDraft.mockResolvedValue({ state: 'ready', texts: ['Who gets the water first?'] });
    render(<SuggestDocumentDialog documentId="d1" onClose={jest.fn()} />);
    const question = await screen.findByRole('textbox', { name: /researchMode.docs.wordQuestion/ });
    await waitFor(() => expect((question as HTMLTextAreaElement).value).toBe('Who gets the water first?'));
    expect(mockAskDraft).toHaveBeenCalledWith('d1', 'question');
    fireEvent.click(screen.getByRole('button', { name: 'researchMode.docs.continue' }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'researchMode.docs.title' }), { target: { value: 'Mine' } });
    fireEvent.click(screen.getByRole('button', { name: 'researchMode.docs.continue' }));
    fireEvent.click(await screen.findByRole('button', { name: 'researchMode.docs.create' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0][2]).toEqual({ title: 'Mine', start: 'copy', question: 'Who gets the water first?' });
  });

  it('puts the title in the field when the AI did not help', async () => {
    family = familyOf({ questionState: 'needs-wording' });
    mockAskDraft.mockResolvedValue({ state: 'failed' });
    render(<SuggestDocumentDialog documentId="d1" onClose={jest.fn()} />);
    const question = await screen.findByRole('textbox', { name: /researchMode.docs.wordQuestion/ });
    await waitFor(() => expect((question as HTMLTextAreaElement).value).toBe('Title d1'));
    expect(screen.getByText('researchMode.docs.draftFailed')).toBeTruthy();
  });

  it('says the limit and leads to the list, with nothing to fill', async () => {
    family = familyOf({ left: 0, documents: [documentOf('d1'), documentOf('d2')] });
    render(<SuggestDocumentDialog documentId="d1" onClose={jest.fn()} />);
    expect(await screen.findByText('researchMode.docs.limit')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('link', { name: 'researchMode.docs.all' }).getAttribute('href')).toBe('/documents/q?from=d1');
  });

  it('closes on Escape', async () => {
    const onClose = jest.fn();
    render(<SuggestDocumentDialog documentId="d1" onClose={onClose} />);
    await screen.findByRole('dialog');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});

describe('DocumentEvaluation', () => {
  it('takes the evaluation back when the chosen face is pressed again', async () => {
    render(
      <DocumentEvaluation document={documentOf('d2', { myEvaluation: 0.5 })} scale="faces" isGuest={false} onSignIn={jest.fn()} />
    );
    const chosen = screen.getByRole('button', { name: 'researchMode.docs.face.4' });
    expect(chosen.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chosen);
    await waitFor(() => expect(writes).toEqual([['/api/research/documents/d2/evaluation', 'POST', { evaluation: null }]]));
    await waitFor(() => expect(chosen.getAttribute('aria-pressed')).toBe('false'));
  });

  it('shows thumbs for a thumbs question', () => {
    render(<DocumentEvaluation document={documentOf('d2')} scale="thumbs" isGuest={false} onSignIn={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'researchMode.for' }));
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('has no key on my own document', () => {
    render(<DocumentEvaluation document={documentOf('d2', { isMine: true })} scale="faces" isGuest={false} onSignIn={jest.fn()} />);
    expect(screen.getByText('researchMode.ownWording')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sends a guest to sign in', () => {
    const onSignIn = jest.fn();
    render(<DocumentEvaluation document={documentOf('d2')} scale="faces" isGuest onSignIn={onSignIn} />);
    fireEvent.click(screen.getByRole('button', { name: 'researchMode.docs.face.5' }));
    expect(onSignIn).toHaveBeenCalled();
    expect(writes).toHaveLength(0);
  });
});

describe('DraftBar', () => {
  it('is hidden on a published document, without asking the server', () => {
    render(<DraftBar documentId="d2" place="editor" isDraft={false} />);
    expect(screen.queryByText('researchMode.docs.draftPrivate')).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('is hidden when the server does not list the draft as mine', async () => {
    render(<DraftBar documentId="d9" place="editor" isDraft />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(screen.queryByText('researchMode.docs.draftPrivate')).toBeNull();
  });

  it('asks before publishing, naming the first document', async () => {
    family = familyOf({ documents: [documentOf('d1'), documentOf('d2', { isDraft: true, isMine: true })] });
    render(<DraftBar documentId="d2" place="editor" isDraft />);
    expect(await screen.findByText('researchMode.docs.draftPrivate')).toBeTruthy();
    const publish = screen.getByRole('button', { name: 'researchMode.docs.publish' });
    await waitFor(() => expect((publish as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(publish);
    expect(screen.getByText('researchMode.docs.publishConfirm')).toBeTruthy();
    expect(writes).toHaveLength(0);
  });
});
