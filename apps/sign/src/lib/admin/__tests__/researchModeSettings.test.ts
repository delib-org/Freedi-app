/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import type { Firestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin, verifyAuthHeader } from '@/lib/firebase/admin';
import { checkAdminAccess } from '@/lib/utils/adminAccess';
import { DEFAULT_DOCUMENT_SETTINGS } from '@/types';
import { GET, PUT } from '../../../../app/api/admin/settings/[docId]/route';
import { isDocumentInResearchMode } from '../documentStatus';

jest.mock('@/lib/firebase/admin', () => ({
  verifyAuthHeader: jest.fn(),
  verifySessionCookieValue: jest.fn(),
  getFirestoreAdmin: jest.fn(),
  getFirebaseAdmin: jest.fn(),
}));
jest.mock('@/lib/utils/adminAccess', () => ({
  checkAdminAccess: jest.fn(),
  checkDocumentAccess: jest.fn(),
}));

const DOC_ID = 'doc';
const context = { params: Promise.resolve({ docId: DOC_ID }) };
let stored: Record<string, unknown> | undefined;
const update = jest.fn();

const db = {
  collection: () => ({
    doc: () => ({
      get: async () => ({ exists: true, data: () => ({ signSettings: stored }) }),
      update,
    }),
  }),
} as unknown as Firestore;

function request(body?: Record<string, unknown>): NextRequest {
  return new NextRequest(`http://localhost/api/admin/settings/${DOC_ID}`, {
    method: body ? 'PUT' : 'GET',
    headers: { authorization: 'Bearer token' },
    ...(body && { body: JSON.stringify(body) }),
  });
}

function savedSettings(): Record<string, unknown> {
  return update.mock.calls[0][0].signSettings;
}

function asAdmin(permissionLevel: string): void {
  (checkAdminAccess as jest.Mock).mockResolvedValue({ isAdmin: true, permissionLevel });
}

beforeEach(() => {
  jest.clearAllMocks();
  stored = undefined;
  (getFirebaseAdmin as jest.Mock).mockReturnValue({ db });
  (verifyAuthHeader as jest.Mock).mockResolvedValue({ uid: 'admin', isAnonymous: false });
  asAdmin('admin');
});

describe('settings API, document that never used Research Mode', () => {
  it('returns no Research Mode field', async () => {
    const body = await (await GET(request(), context)).json();
    expect(Object.keys(body).filter((key) => key.startsWith('research'))).toEqual([]);
  });

  it('stores no Research Mode field on an ordinary save', async () => {
    await PUT(request({ allowComments: false }), context);
    expect(savedSettings().allowComments).toBe(false);
    expect(Object.keys(savedSettings()).filter((key) => key.startsWith('research'))).toEqual([]);
  });

  it('defaults to off', () => expect(DEFAULT_DOCUMENT_SETTINGS.researchMode).toBe(false));
});

describe('settings API, Research Mode', () => {
  it('turns on and is read back, changing no other setting', async () => {
    await PUT(request({ allowComments: true }), context);
    const before = savedSettings();
    update.mockClear();
    await PUT(request({ allowComments: true, researchMode: true }), context);
    expect(savedSettings()).toEqual({ ...before, researchMode: true });

    stored = savedSettings();
    expect((await (await GET(request(), context)).json()).researchMode).toBe(true);
  });

  it('survives a save that does not mention it', async () => {
    stored = { researchMode: true, researchModeAdvanced: { refutationWeight: 6, waitingPeriodDays: 7, closureThreshold: 0.9 } };
    await PUT(request({ isPublic: false }), context);
    expect(savedSettings()).toMatchObject(stored);
  });

  it('turns off', async () => {
    stored = { researchMode: true };
    await PUT(request({ researchMode: false }), context);
    expect(savedSettings().researchMode).toBe(false);
  });

  it('refuses a viewer', async () => {
    asAdmin('viewer');
    expect((await PUT(request({ researchMode: true }), context)).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('isDocumentInResearchMode', () => {
  it('is on only for true', async () => {
    expect(await isDocumentInResearchMode(db, DOC_ID)).toBe(false);
    stored = { researchMode: true };
    expect(await isDocumentInResearchMode(db, DOC_ID)).toBe(true);
    expect(await isDocumentInResearchMode(db, '')).toBe(false);
  });

  it('counts as off when the read fails', async () => {
    const broken = { collection: () => { throw new Error('down'); } } as unknown as Firestore;
    expect(await isDocumentInResearchMode(broken, DOC_ID)).toBe(false);
  });
});
