import type { Firestore } from 'firebase-admin/firestore';
import { clearTestData, purgeUserData } from '../dataManagement';

jest.mock('firebase-admin/firestore', () => ({ FieldValue: { increment: (value: number) => ({ increment: value }) } }));
jest.mock('@/lib/utils/logger', () => ({ logger: { info: jest.fn(), error: jest.fn() } }));

type Fields = Record<string, unknown>;

const DOC = 'doc';
const OWNER = 'owner';
const own = { creatorId: OWNER, topParentId: DOC };

function setup(): { db: Firestore; deleted: string[] } {
  const statements: Record<string, Fields> = {
    [DOC]: { ...own, statementType: 'document' },
    paragraph: { ...own, statementType: 'paragraph' },
    olderParagraph: { ...own, statementType: 'option', doc: { isOfficialParagraph: true } },
    history_1_paragraph: { ...own, statementType: 'paragraph', hide: true },
    comment: { ...own, statementType: 'statement' },
    suggestion: { ...own, statementType: 'option' },
  };
  const deleted: string[] = [];
  const query = (rows: Array<[string, Fields]>) => ({
    where: (field: string, _operator: string, value: unknown) =>
      query(rows.filter(([, data]) => data[field] === value)),
    get: async () => ({ docs: rows.map(([id, data]) => ({ id, data: () => data })) }),
    doc: (id = 'new') => ({ id, get: async () => ({ data: () => undefined }), collection: () => query([]), set: async () => undefined }),
  });
  const db = {
    collection: (name: string) => query(name === 'statements' ? Object.entries(statements) : []),
    batch: () => ({
      set: () => undefined,
      update: () => undefined,
      delete: ({ id }: { id: string }) => void deleted.push(id),
      commit: async () => undefined,
    }),
  };

  return { db: db as unknown as Firestore, deleted };
}

describe('clearing data keeps the document', () => {
  it("when its creator's data is removed", async () => {
    const { db, deleted } = setup();
    await purgeUserData(db, DOC, OWNER, 'admin', undefined, 1);
    expect(deleted.sort()).toEqual(['comment', 'suggestion']);
  });

  it('when all test data is cleared, with paragraphs stored as options', async () => {
    const { db, deleted } = setup();
    await clearTestData(db, DOC, 'admin', undefined, 1);
    expect(deleted.sort()).toEqual(['comment', 'suggestion']);
  });
});
