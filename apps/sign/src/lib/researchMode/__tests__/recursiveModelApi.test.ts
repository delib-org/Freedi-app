/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { BETA_PRIOR_VALIDITY, ResearchLink, StatementType, UNTESTED_RESEARCH_SCORE } from '@freedi/shared-types';
import { getFirestoreAdmin, verifyAuthHeader } from '@/lib/firebase/admin';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { checkAdminAccess, checkDocumentAccess } from '@/lib/utils/adminAccess';
import { POST as add } from '../../../../app/api/research/arguments/route';
import { PUT as edit, DELETE as remove } from '../../../../app/api/research/arguments/[argumentId]/route';
import { POST as examine, DELETE as withdraw } from '../../../../app/api/research/arguments/[argumentId]/examination/route';
import { GET as readDocument } from '../../../../app/api/research/documents/[documentId]/route';
import { POST as addItem } from '../../../../app/api/research/documents/[documentId]/items/route';
import { GET as readDraft, POST as requestDraft } from '../../../../app/api/research/drafts/route';
import { POST as propose } from '../../../../app/api/suggestions/[paragraphId]/route';
import type { ResearchDocumentView } from '../viewTypes';

jest.mock('@/lib/firebase/admin', () => ({
  verifyAuthHeader: jest.fn(),
  verifySessionCookieValue: jest.fn(),
  getFirestoreAdmin: jest.fn(),
  getFirebaseAdmin: jest.fn(),
}));
jest.mock('@/lib/admin/blocklist', () => ({ isUserBlocked: jest.fn() }));
jest.mock('@/lib/utils/adminAccess', () => ({
  checkAdminAccess: jest.fn(),
  checkDocumentAccess: jest.fn(),
  getDocumentCollaborators: jest.fn(async () => []),
  checkPermission: (level: string | null) => level === 'admin',
}));

type Fields = Record<string, unknown>;
let store: Record<string, Record<string, Fields>>;

interface Ref {
  id: string;
  name: string;
  get: () => Promise<unknown>;
  set: (data: Fields) => Promise<void>;
  update: (data: Fields) => Promise<void>;
  delete: () => Promise<void>;
  collection: (sub: string) => { doc: (subId?: string) => Ref };
}

function fakeDb(): unknown {
  const docRef = (name: string, id: string): Ref => ({
    id,
    name,
    get: async () => ({ id, exists: Boolean(store[name]?.[id]), data: () => store[name]?.[id] }),
    set: async (data) => { (store[name] ??= {})[id] = data; },
    update: async (data) => { store[name][id] = { ...store[name][id], ...data }; },
    delete: async () => { delete store[name]?.[id]; },
    collection: (sub) => ({ doc: (subId = `s${Math.random()}`) => docRef(`${name}/${id}/${sub}`, subId) }),
  });
  type Test = (row: Fields) => boolean;
  const query = (name: string, tests: Test[]): Fields => ({
    where: (field: string, op: string, value: unknown) =>
      query(name, [...tests, (row) => {
        const actual = row[field];
        if (op === 'in') return (value as unknown[]).includes(actual);
        if (op === 'array-contains') return Array.isArray(actual) && actual.includes(value);

        return actual === value;
      }]),
    limit: () => query(name, tests),
    get: async () => {
      const docs = Object.entries(store[name] ?? {})
        .filter(([, row]) => tests.every((test) => test(row)))
        .map(([id, row]) => ({ id, data: () => row }));

      return { docs, size: docs.length, empty: docs.length === 0 };
    },
  });
  const transaction = {
    get: (target: { get: () => unknown }) => target.get(),
    set: (target: Ref, data: Fields) => void target.set(data),
    update: (target: Ref, data: Fields) => void target.update(data),
    delete: (target: Ref) => void target.delete(),
  };

  return {
    collection: (name: string) => ({ ...query(name, []), doc: (id = `d${Math.random()}`) => docRef(name, id) }),
    runTransaction: (run: (t: typeof transaction) => Promise<unknown>) => run(transaction),
  };
}

function call(body?: Fields, method = 'POST', query = ''): NextRequest {
  return new NextRequest(`http://localhost/api/research${query}`, {
    method,
    headers: { authorization: 'Bearer token' },
    ...(body && { body: JSON.stringify(body) }),
  });
}

const on = (argumentId: string) => ({ params: Promise.resolve({ argumentId }) });
const inParagraph = { params: Promise.resolve({ paragraphId: 'p' }) };
const jobs = (): string[] => Object.keys(store.researchModeJobs ?? {}).sort();
const signIn = (uid: string): void => {
  (verifyAuthHeader as jest.Mock).mockResolvedValue({ uid, email: null, displayName: uid, isAnonymous: false });
};
const proposal = { suggestedContent: 'The text, measured twice', documentId: 'doc', originalContent: 'Text', improvesOn: 'p' };
async function proposed(change: Fields = {}): Promise<{ status: number; id: string; existingId?: string }> {
  const response = await propose(call({ ...proposal, ...change }), inParagraph);
  const body = await response.json();

  return { status: response.status, id: body.suggestion?.suggestionId, existingId: body.existingId };
}
const added = async (body: Fields): Promise<string> => (await (await add(call(body))).json()).argumentId;
const view = async (): Promise<ResearchDocumentView> =>
  (await readDocument(call(undefined, 'GET'), { params: Promise.resolve({ documentId: 'doc' }) })).json();

beforeEach(() => {
  jest.clearAllMocks();
  const evidence = {
    parentId: 'p', parents: ['doc', 'p'], statementType: StatementType.evidence, creatorId: 'critic',
    creator: { uid: 'critic', displayName: 'Critic' }, dialecticType: 'critique', researchDocumentId: 'doc',
    researchValidity: { ...BETA_PRIOR_VALIDITY, force: 0.8, severity: 0.4 }, evidenceStatus: 'scored', createdAt: 1,
  };
  store = {
    statements: {
      doc: { statementId: 'doc', parentId: 'top', statement: 'Doc', signSettings: { researchMode: true, enableSuggestions: true } },
      p: { statementId: 'p', parentId: 'doc', topParentId: 'doc', statementType: StatementType.paragraph, statement: '<p>Text</p>', creatorId: 'owner', researchScore: UNTESTED_RESEARCH_SCORE },
      k: { ...evidence, statementId: 'k', statement: 'Too vague' },
      fell: { ...evidence, statementId: 'fell', statement: 'Wrong', researchValidity: { ...BETA_PRIOR_VALIDITY, beta: 6, stands: 0.1 } },
      q: { ...evidence, statementId: 'q', statement: 'How was it measured?', creatorId: 'asker', dialecticType: undefined, researchLink: ResearchLink.question },
      m: { ...evidence, statementId: 'm', statement: 'It was measured', dialecticType: undefined, researchLink: ResearchLink.premise, researchPartOf: ['p'] },
    },
  };
  (getFirestoreAdmin as jest.Mock).mockReturnValue(fakeDb());
  (isUserBlocked as jest.Mock).mockResolvedValue(false);
  (checkDocumentAccess as jest.Mock).mockResolvedValue(false);
  (checkAdminAccess as jest.Mock).mockResolvedValue({ isAdmin: false, permissionLevel: null, isViewer: false });
  signIn('reader');
});

describe('questions', () => {
  it('are asked on a wording or an argument, scored by nobody', async () => {
    const id = await added({ parentId: 'k', text: 'Why?', link: 'question' });
    expect(store.statements[id]).toMatchObject({ researchLink: 'question', parentId: 'k' });
    expect(store.statements[id].dialecticType).toBeUndefined();
    expect(jobs()).toEqual([]);
  });

  it.each([
    ['an argument on a question', { parentId: 'q', text: 'Bad', dialecticType: 'critique' }],
    ['a question on a part', { parentId: 'm', text: 'Why?', link: 'question' }],
    ['a premise of an argument', { parentId: 'k', text: 'Claim', link: 'premise' }],
    ['an unknown link', { parentId: 'p', text: 'Claim', link: 'other' }],
  ])('refuses %s', async (_what, body) => expect((await add(call(body))).status).toBe(400));

  it('cannot be examined', async () => {
    expect((await examine(call({ vote: 'endorse' }), on('q'))).status).toBe(404);
  });

  it('only the asker turns an unanswered one into a critique', async () => {
    const body = { parentId: 'p', text: 'Cannot be assessed', dialecticType: 'critique', fromQuestion: 'q' };
    expect((await add(call(body))).status).toBe(403);
    signIn('asker');
    const id = await added(body);
    expect(store.statements.q.hide).toBe(true);
    expect(store.statements[id].researchLink).toBeUndefined();
  });

  it('answered, it is no longer turned into a critique', async () => {
    await proposed({ answers: 'q', answerText: 'Twice a day' });
    signIn('asker');
    const body = { parentId: 'p', text: 'Cannot be assessed', dialecticType: 'critique', fromQuestion: 'q' };
    expect((await add(call(body))).status).toBe(409);
  });
});

describe('a new wording', () => {
  it('brings the critiques it has to answer, and shares the parts', async () => {
    const { id } = await proposed();
    expect(store.statements[`k--${id}`]).toMatchObject({ parentId: id, creatorId: 'critic', researchCarriedFrom: 'k' });
    expect(store.statements[`fell--${id}`]).toBeUndefined();
    expect(store.statements[`q--${id}`]).toBeUndefined();
    expect(store.statements.m.researchPartOf).toEqual(['p', id]);
    expect(jobs()).toEqual([`wording--${id}`]);
  });

  it('with an answer, gets it as a part of its own', async () => {
    const { id } = await proposed({ answers: 'q', answerText: 'Twice a day' });
    expect(store.statements[id]).toMatchObject({ researchAnswers: 'q', researchAnswerText: 'Twice a day', researchImprovesOn: 'p' });
    const part = Object.values(store.statements).find((each) => each.researchLink === 'premise' && each.statementId !== 'm');
    expect(part).toMatchObject({ statement: 'How was it measured? Twice a day', researchPartOf: [id], creatorId: 'reader' });
    expect((await remove(call(undefined, 'DELETE'), on(part?.statementId as string))).status).toBe(409);
    expect((await view()).wordings[0].questions[0].answerIds).toEqual([id]);
  });

  it('refuses an answer to a question of another wording', async () => {
    store.statements.q.parentId = 'k';
    expect((await proposed({ answers: 'q', answerText: 'Twice a day' })).status).toBe(400);
  });

  it('is refused when the words are already here', async () => {
    const { id } = await proposed();
    expect(await proposed({ suggestedContent: ' the text,  measured twice. ' })).toMatchObject({ status: 409, existingId: id });
    store.statements.p.statement = '<p>The text of it</p>';
    expect(await proposed({ suggestedContent: 'The text of it' })).toMatchObject({ status: 409, existingId: 'p' });
  });

  it('with the mode off, the same words are stored as ever, and nothing comes along', async () => {
    store.statements.doc.signSettings = { researchMode: false };
    store.statements.p.statement = proposal.suggestedContent;
    const before = Object.keys(store.statements).length;
    const { status, id } = await proposed({ answers: 'q', answerText: 'x' });
    expect(status).toBe(200);
    expect(Object.keys(store.statements).length).toBe(before + 1);
    expect(Object.keys(store.statements[id]).filter((key) => key.startsWith('research'))).toEqual([]);
  });
});

describe('an old critique on the new wording', () => {
  let copy: string;
  beforeEach(async () => {
    signIn('proposer');
    copy = `k--${(await proposed()).id}`;
  });

  it('is judged by others only', async () => {
    expect((await examine(call({ vote: 'reject' }), on(copy))).status).toBe(403);
    signIn('critic');
    expect((await examine(call({ vote: 'endorse' }), on(copy))).status).toBe(403);
    signIn('reader');
    expect((await examine(call({ vote: 'reject' }), on(copy))).status).toBe(200);
  });

  it('is withdrawn by the critic, also after it was examined; the first stays', async () => {
    signIn('reader');
    await examine(call({ vote: 'endorse' }), on(copy));
    expect((await remove(call(undefined, 'DELETE'), on(copy))).status).toBe(403);
    signIn('critic');
    expect((await remove(call(undefined, 'DELETE'), on(copy))).status).toBe(200);
    expect(store.statements[copy].hide).toBe(true);
    expect(store.statements.k.hide).toBeUndefined();
  });

  it('accepted by the critic, stays as a passed test when it stood before', async () => {
    const accept = () => remove(call({ answersMe: true }, 'DELETE'), on(copy));
    store.statements.k.researchValidity = { ...BETA_PRIOR_VALIDITY, alpha: 5, stands: 0.9 };
    signIn('reader');
    expect((await accept()).status).toBe(403);
    signIn('critic');
    expect((await accept()).status).toBe(200);
    expect(store.statements[copy]).toMatchObject({ researchIsAnswered: true });
    expect(store.statements[copy].hide).toBeUndefined();
  });

  it('accepted by the critic, leaves when nobody examined it before', async () => {
    signIn('critic');
    await remove(call({ answersMe: true }, 'DELETE'), on(copy));
    expect(store.statements[copy].hide).toBe(true);
    expect(store.statements[copy].researchIsAnswered).toBeUndefined();
  });

  it('whoever wrote the new text does not accept it for themselves', async () => {
    store.statements.k.creatorId = 'proposer';
    store.statements[copy].creatorId = 'proposer';
    expect((await remove(call({ answersMe: true }, 'DELETE'), on(copy))).status).toBe(403);
  });

  it('is not reworded', async () => {
    signIn('critic');
    expect((await edit(call({ text: 'Softer' }, 'PUT'), on(copy))).status).toBe(409);
  });
});

describe('answering a question on an argument', () => {
  beforeEach(() => {
    store.statements.q.parentId = 'k';
    store.statements.k2 = { ...store.statements.k, statementId: 'k2', parentId: 'k', parents: ['doc', 'p', 'k'], creatorId: 'other' };
    store.researchExaminations = { v: { statementId: 'k', evaluatorId: 'x', evaluation: 1 } };
  });
  const body = { text: 'Too vague: measured how?', answers: 'q', answerText: 'By hand' };

  it('is for its author, who may then change a tested one', async () => {
    expect((await edit(call(body, 'PUT'), on('k'))).status).toBe(403);
    signIn('critic');
    const { argumentId } = await (await edit(call(body, 'PUT'), on('k'))).json();
    expect(store.statements.k).toMatchObject({ hide: true, researchSupersededBy: argumentId });
    expect(store.statements[argumentId].researchAnswers).toBe('q');
    expect(store.statements[`k2--${argumentId}`]).toMatchObject({ parentId: argumentId, researchCarriedFrom: 'k2' });
    const old = (await view()).wordings[0].arguments.find((each) => each.argumentId === 'k');
    expect(old).toMatchObject({ isDeleted: true, supersededBy: argumentId, text: 'Too vague' });
  });

  it('without an answer a tested one still cannot change', async () => {
    signIn('critic');
    expect((await edit(call({ text: 'Other text' }, 'PUT'), on('k'))).status).toBe(409);
  });
});

describe('parts', () => {
  it('are scored again in every wording that has them', async () => {
    store.statements.m.researchPartOf = ['p', 'o'];
    await examine(call({ vote: 'reject' }), on('m'));
    expect(jobs()).toEqual(['wording--o', 'wording--p']);
  });

  it('true, not true and not needed are one answer in each wording', async () => {
    await examine(call({ facet: 'notNeeded', wordingId: 'p' }), on('m'));
    expect((await view()).wordings[0].parts[0]).toMatchObject({ isMyNotNeeded: true, notNeeded: 1, isNeeded: false, endorsements: 0 });
    await examine(call({ vote: 'endorse', wordingId: 'p' }), on('m'));
    expect(Object.keys(store.researchExaminations)).toEqual(['reader--m']);
    expect((await view()).wordings[0].parts[0]).toMatchObject({ isMyNotNeeded: false, isNeeded: true, endorsements: 1 });
  });

  it('a facet is refused where it has no meaning', async () => {
    for (const [id, body] of [['k', { facet: 'notNeeded', wordingId: 'p' }], ['m', { facet: 'notNeeded', wordingId: 'x' }], ['m', { facet: 'wanted', vote: 1 }]] as const) {
      expect((await examine(call(body), on(id))).status).toBe(400);
    }
  });

  it('whoever wrote a wording it is in does not judge it', async () => {
    signIn('proposer');
    await proposed();
    expect((await examine(call({ vote: 'endorse' }), on('m'))).status).toBe(403);
  });

  it('take arguments, which are not listed under the wording itself', async () => {
    const id = await added({ parentId: 'm', text: 'Because', dialecticType: 'critique' });
    const [wording] = (await view()).wordings;
    expect(wording.arguments.map(({ argumentId }) => argumentId)).not.toContain(id);
    expect(wording.parts[0].arguments.map(({ argumentId }) => argumentId)).toEqual([id]);
  });
});

describe('consequences', () => {
  it('have two judgements that do not mix', async () => {
    const id = await added({ parentId: 'p', text: 'People will leave', link: 'consequence' });
    signIn('other');
    await examine(call({ vote: 'reject' }), on(id));
    await examine(call({ facet: 'wanted', vote: -1 }), on(id));
    expect((await examine(call({ facet: 'wanted', vote: 0.3 }), on(id))).status).toBe(400);
    expect((await view()).wordings[0].parts.find(({ partId }) => partId === id)).toMatchObject({
      rejections: 1, endorsements: 0, myVote: -1, wanted: -1, myWanted: -1, wantedCount: 1,
    });
    await withdraw(call({ facet: 'wanted' }, 'DELETE'), on(id));
    expect(Object.keys(store.researchExaminations)).toEqual([`other--${id}`]);
  });
});

describe('drafts', () => {
  it('are asked from what is stored, and read by the person who asked', async () => {
    const { requestId } = await (await requestDraft(call({ targetId: 'q', kind: 'join', answer: 'By hand' }))).json();
    expect(store.researchDrafts['doc--reader'].request).toEqual({ kind: 'join', sentence: 'Text', question: 'How was it measured?', answer: 'By hand' });
    expect(jobs()).toEqual(['draft--doc--reader']);
    store.researchDrafts['doc--reader'].result = ['Text, by hand'];
    const read = async () => (await readDraft(call(undefined, 'GET', `?targetId=q&requestId=${requestId}`))).json();
    expect((await read()).texts).toEqual(['Text, by hand']);
    signIn('other');
    expect((await read()).texts).toBeNull();
  });

  it('are limited, and refused with the mode off', async () => {
    const ask = () => requestDraft(call({ targetId: 'p', kind: 'premises' }));
    await ask();
    expect((store.researchDrafts['doc--reader'].request as Fields).known).toEqual(['It was measured']);
    store.researchDrafts['doc--reader'].count = 60;
    expect((await ask()).status).toBe(409);
    store.statements.doc.signSettings = { researchMode: false };
    expect((await ask()).status).toBe(404);
  });
});

describe('about the whole document', () => {
  const inDocument = { params: Promise.resolve({ documentId: 'doc' }) };
  const addAbout = async (link: string, text = 'Majority or minority?') => {
    const response = await addItem(call({ link, text }), inDocument);

    return { status: response.status, id: (await response.json()).itemId as string };
  };
  const answer = (questionId: string, text = 'The minority too') =>
    propose(call({ ...proposal, suggestedContent: text, improvesOn: undefined }), { params: Promise.resolve({ paragraphId: questionId }) });

  it('a question has answers that compete, can be improved, and replace nothing', async () => {
    const { id } = await addAbout('question');
    const first = (await (await answer(id)).json()).suggestion.suggestionId as string;
    expect((await answer(id)).status).toBe(409);
    const body = { ...proposal, suggestedContent: 'The minority, when it is large', improvesOn: first };
    expect((await propose(call(body), { params: Promise.resolve({ paragraphId: id }) })).status).toBe(200);
    expect((await add(call({ parentId: first, text: 'How large?', dialecticType: 'critique' }))).status).toBe(200);
    const seen = await view();
    expect(seen.documentQuestions).toMatchObject([{ itemId: id, text: 'Majority or minority?' }]);
    const answers = seen.wordings.filter(({ paragraphId }) => paragraphId === id);
    expect(answers).toHaveLength(2);
    expect(answers.every(({ isCurrent }) => !isCurrent)).toBe(true);
    expect(answers.find(({ wordingId }) => wordingId === first)?.arguments).toHaveLength(1);
  });

  it('takes no votes and no arguments itself, and an answer to it is no wording it improves', async () => {
    const { id } = await addAbout('question');
    signIn('other');
    expect((await examine(call({ vote: 'endorse' }), on(id))).status).toBe(404);
    expect((await add(call({ parentId: id, text: 'No way', dialecticType: 'critique' }))).status).toBe(400);
    const body = { ...proposal, improvesOn: id };
    expect((await propose(call(body), { params: Promise.resolve({ paragraphId: id }) })).status).toBe(400);
  });

  it('the asker deletes it only while nobody answered, an admin always with its answers', async () => {
    const { id } = await addAbout('question');
    await answer(id);
    expect((await remove(call(undefined, 'DELETE'), on(id))).status).toBe(409);
    (checkAdminAccess as jest.Mock).mockResolvedValue({ isAdmin: true, permissionLevel: 'admin', isViewer: false });
    expect((await remove(call(undefined, 'DELETE'), on(id))).status).toBe(200);
    const seen = await view();
    expect(seen.documentQuestions).toEqual([]);
    expect(seen.wordings.some(({ paragraphId }) => paragraphId === id)).toBe(false);
  });

  it('a remark is only read: no answers, no arguments, no link from a sentence', async () => {
    const { id } = await addAbout('note', 'Let us stop and check');
    expect((await answer(id)).status).toBe(404);
    expect((await add(call({ parentId: id, text: 'No way', dialecticType: 'critique' }))).status).toBe(400);
    expect((await add(call({ parentId: 'p', text: 'A remark', link: 'note' }))).status).toBe(400);
    expect((await view()).processNotes).toMatchObject([{ itemId: id, text: 'Let us stop and check' }]);
    expect((await remove(call(undefined, 'DELETE'), on(id))).status).toBe(200);
    expect((await view()).processNotes).toEqual([]);
  });

  it('is refused with the mode off, and to whoever did not sign in', async () => {
    (verifyAuthHeader as jest.Mock).mockResolvedValue(null);
    expect((await addAbout('question')).status).toBe(401);
    store.statements.doc.signSettings = {};
    signIn('reader');
    expect((await addAbout('question')).status).toBe(404);
  });
});
