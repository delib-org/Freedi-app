/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import type { Firestore } from 'firebase-admin/firestore';
import { NotificationFrequency, ResearchPlace, Statement, StatementType } from '@freedi/shared-types';
import { getFirestoreAdmin, verifyAuthHeader } from '@/lib/firebase/admin';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { checkAdminAccess, checkDocumentAccess, getDocumentCollaborators } from '@/lib/utils/adminAccess';
import { languages, LanguagesEnum } from '@freedi/shared-i18n';
import { PUT as follow } from '../../../../app/api/research/documents/[documentId]/following/route';
import { GET as askToStop, POST as stop } from '../../../../app/api/email/unsubscribe/route';
import { buildEmail, buildSection, plainText, ResearchEvent } from '../emailContent';
import { nextDigestAt, notifyFollowers } from '../notify';

jest.mock('@/lib/firebase/admin', () => ({
  verifyAuthHeader: jest.fn(),
  verifySessionCookieValue: jest.fn(),
  getFirestoreAdmin: jest.fn(),
}));
jest.mock('@/lib/admin/blocklist', () => ({ isUserBlocked: jest.fn() }));
jest.mock('@/lib/utils/adminAccess', () => ({
  checkAdminAccess: jest.fn(),
  checkDocumentAccess: jest.fn(),
  getDocumentCollaborators: jest.fn(),
  checkPermission: () => false,
}));

type Fields = Record<string, unknown>;
let store: Record<string, Record<string, Fields>>;
const queue = (): Fields[] => Object.values(store.notificationQueue ?? {});

function fakeDb(): Firestore {
  const ref = (name: string, id: string) => ({
    get: async () => ({ exists: Boolean(store[name]?.[id]), data: () => store[name]?.[id] }),
    set: async (data: Fields) => void ((store[name] ??= {})[id] = data),
    update: async (data: Fields) => void Object.assign(store[name][id], data),
  });
  type Ref = ReturnType<typeof ref>;
  const transaction = { get: (target: Ref) => target.get(), set: (target: Ref, data: Fields) => void target.set(data) };

  return {
    collection: (name: string) => ({
      doc: (id: string) => ref(name, id),
      where: (field: string, _op: string, value: unknown) => ({
        get: async () => ({
          docs: Object.values(store[name] ?? {}).filter((row) => row[field] === value).map((row) => ({ data: () => row })),
        }),
      }),
    }),
    runTransaction: (run: (t: typeof transaction) => Promise<unknown>) => run(transaction),
  } as unknown as Firestore;
}

function follower(userId: string, frequency: NotificationFrequency, language?: string): void {
  store.researchFollowers[`doc--${userId}`] = {
    documentId: 'doc', userId, frequency, unsubscribeToken: `token-${userId}`, updatedAt: 1, ...(language && { language }),
  };
}

const place = (): ResearchPlace => {
  const paragraph = { statementId: 'p', statement: '<p>Now &amp; here</p>' } as Statement;

  return {
    document: store.statements.doc as unknown as Statement, documentId: 'doc', paragraph, wording: paragraph, node: paragraph, isCurrent: true, isEarlier: false,
  } as ResearchPlace;
};
const proposal = (change: Fields = {}): Statement =>
  ({ statementId: 'o', parentId: 'p', statement: 'Later <b>', statementType: StatementType.option, creatorId: 'writer', creator: { uid: 'writer', displayName: 'Dana' }, ...change }) as unknown as Statement;

beforeEach(() => {
  jest.clearAllMocks();
  store = { statements: { doc: { statementId: 'doc', statement: 'Title', creatorId: 'owner', signSettings: { researchMode: true, isPublic: true } } }, researchFollowers: {} };
  (getFirestoreAdmin as jest.Mock).mockImplementation(fakeDb);
  (isUserBlocked as jest.Mock).mockResolvedValue(false);
  (checkAdminAccess as jest.Mock).mockResolvedValue({ isAdmin: false });
  (getDocumentCollaborators as jest.Mock).mockResolvedValue([]);
  (verifyAuthHeader as jest.Mock).mockResolvedValue({ uid: 'reader', email: null, displayName: 'reader', isAnonymous: false });
});

describe('who is written to', () => {
  it('people invited, once a day from the start; not the author of the news', async () => {
    (getDocumentCollaborators as jest.Mock).mockResolvedValue([{ userId: 'writer' }, { userId: 'guest' }]);
    await notifyFollowers(fakeDb(), place(), proposal());
    expect(queue().map(({ userId, frequency }) => [userId, frequency])).toEqual([['owner', 'daily'], ['guest', 'daily']]);
    expect(queue()[0].deliverAt).toBeGreaterThan(Date.now());
  });

  it('not a blocked person, one who may not read, or one who chose no email', async () => {
    store.statements.doc.signSettings = { researchMode: true, isPublic: false };
    (isUserBlocked as jest.Mock).mockImplementation(async (_db, _doc, uid) => uid === 'owner');
    (checkDocumentAccess as jest.Mock).mockImplementation(async (_db, _doc, uid) => uid !== 'stranger');
    follower('stranger', NotificationFrequency.INSTANT);
    follower('quiet', NotificationFrequency.NONE);
    follower('muted', NotificationFrequency.INSTANT);
    store.notificationSettings = { muted: { muted: true } };
    await notifyFollowers(fakeDb(), place(), proposal());
    expect(queue()).toEqual([]);
  });

  it('not a person whose invitation ended, unless they chose to follow', async () => {
    (getDocumentCollaborators as jest.Mock).mockResolvedValueOnce([{ userId: 'guest' }]);
    await notifyFollowers(fakeDb(), place(), proposal());
    store.notificationQueue = {};
    follower('chose', NotificationFrequency.INSTANT);
    await notifyFollowers(fakeDb(), place(), proposal());
    expect(queue().map(({ userId }) => userId).sort()).toEqual(['chose', 'owner']);
  });

  it('joins a day of news into one email, and never throws', async () => {
    await notifyFollowers(fakeDb(), place(), proposal());
    await notifyFollowers(fakeDb(), place(), proposal({ statementId: 'o2', statement: 'Another' }));
    expect(queue()).toHaveLength(1);
    expect(JSON.stringify(queue()[0].emailSections)).toContain('Later');
    expect(JSON.stringify(queue()[0].emailSections)).toContain('Another');
    (getDocumentCollaborators as jest.Mock).mockRejectedValue(new Error('down'));
    await expect(notifyFollowers(fakeDb(), place(), proposal())).resolves.toBeUndefined();
  });

  it('waits for the next day after the hour', () => {
    expect(nextDigestAt(Date.UTC(2026, 0, 1, 6))).toBe(Date.UTC(2026, 0, 2, 6));
    expect(nextDigestAt(Date.UTC(2026, 0, 1, 5))).toBe(Date.UTC(2026, 0, 1, 6));
  });
});

describe('what it says', () => {
  it('shows both texts safely, right to left, naming nobody', async () => {
    follower('owner', NotificationFrequency.INSTANT, 'he');
    await notifyFollowers(fakeDb(), place(), proposal());
    const html = `${queue()[0].emailHtml}${(queue()[0].emailSections as Array<{ html: string }>)[0].html}`;
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('Now &amp; here');
    expect(html).toContain('Later &lt;b&gt;');
    expect(html).not.toContain('Dana');
    expect(html).toContain('paragraph=p&amp;wording=o');
  });

  it('has every text in every language, and keeps a subject on one line', () => {
    const event: ResearchEvent = { documentTitle: 'T', currentText: '$& x', proposedText: 'b', url: 'https://x' };
    for (const language of Object.values(LanguagesEnum)) {
      expect(languages[language]['researchMode.email.unsubscribeDone']).toBeTruthy();
      const { subject, html } = buildEmail('A\r\nBcc: x', 'https://u', language, true);
      const section = buildSection(event, language);
      expect(html + section).not.toContain('researchMode.');
      expect(section).toContain('$&amp; x');
      expect(subject).not.toMatch(/[\r\n]/);
    }
  });

  it('turns paragraph HTML into words', () => {
    expect(plainText('<p>a&lt;b</p><p>c</p>')).toBe('a<b\nc');
  });
});

describe('the choice', () => {
  const save = (frequency: string) =>
    follow(
      new NextRequest('http://x/api', { method: 'PUT', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ frequency, language: 'he' }) }),
      { params: Promise.resolve({ documentId: 'doc' }) }
    );

  it('is stored, with the language', async () => {
    expect((await save('instant')).status).toBe(200);
    expect(store.researchFollowers['doc--reader']).toMatchObject({ frequency: 'instant', language: 'he' });
    expect((await save('weekly')).status).toBe(400);
  });

  it('does not exist with the mode off, and needs an account', async () => {
    (verifyAuthHeader as jest.Mock).mockResolvedValue({ uid: 'a', isAnonymous: true });
    expect((await save('daily')).status).toBe(401);
    store.statements.doc.signSettings = { researchMode: false };
    expect((await save('daily')).status).toBe(404);
    expect(store.researchFollowers).toEqual({});
  });

  it('stops by the link in an email, only when confirmed and only with its token', async () => {
    follower('reader', NotificationFrequency.DAILY);
    const link = (token: string) => new NextRequest(`http://x/api/email/unsubscribe?f=doc--reader&t=${token}`, { method: 'POST' });
    expect((await stop(link('wrong'))).status).toBe(404);
    expect((await askToStop(link('token-reader'))).status).toBe(200);
    expect(store.researchFollowers['doc--reader'].frequency).toBe('daily');
    expect((await stop(link('token-reader'))).status).toBe(200);
    expect(store.researchFollowers['doc--reader'].frequency).toBe('none');
  });
});
