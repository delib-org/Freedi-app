/**
 * A test-mode participant counts as real only once they rate or answer after
 * test mode was turned off.
 */
type Doc = Record<string, unknown>;

const store = new Map<string, Doc>();
const mockUpdate = jest.fn();
const mockCommit = jest.fn().mockResolvedValue(undefined);
const mockGetDoc = jest.fn();

const snapshot = (path: string) => ({
  exists: store.has(path),
  data: () => store.get(path),
  ref: { path },
});

jest.mock('../../admin', () => ({
  getFirestoreAdmin: () => ({
    collection: (name: string) => ({
      doc: (id: string) => ({
        path: `${name}/${id}`,
        get: async () => {
          mockGetDoc(`${name}/${id}`);

          return snapshot(`${name}/${id}`);
        },
      }),
      where: (field: string, _op: string, value: unknown) => {
        const filters: Array<[string, unknown]> = [[field, value]];
        const query = {
          where: (nextField: string, _nextOp: string, nextValue: unknown) => {
            filters.push([nextField, nextValue]);

            return query;
          },
          get: async () => ({
            docs: Array.from(store.keys())
              .filter((path) => path.startsWith(`${name}/`))
              .filter((path) => filters.every(([f, v]) => store.get(path)?.[f] === v))
              .map(snapshot),
          }),
        };

        return query;
      },
    }),
    batch: () => ({ update: mockUpdate, commit: mockCommit }),
  }),
}));
jest.mock('../surveyCrud', () => ({ getSurveyById: jest.fn() }));
jest.mock('@/lib/utils/errorHandling', () => ({ logError: jest.fn() }));

import { Collections } from '@freedi/shared-types';
import type { Survey } from '@/types/survey';
import { logError } from '@/lib/utils/errorHandling';
import { releaseTestParticipant, releaseTestParticipantById } from '../releaseTestParticipant';
import { getSurveyById } from '../surveyCrud';

const survey = (isTestMode?: boolean): Survey =>
  ({ surveyId: 's1', questionIds: ['q1', 'q2'], isTestMode }) as Survey;

const PROGRESS = 'surveyProgress/s1--u1';
const RATED = `${Collections.userEvaluations}/u1--q1`;
const NOT_RATED = `${Collections.userEvaluations}/u1--q2`;
const OWN_ANSWER = `${Collections.usersData}/d1--u1`;
const OTHER_ANSWER = `${Collections.usersData}/d1--u2`;

const releasedPaths = () => mockUpdate.mock.calls.map(([ref]) => ref.path).sort();

describe('releaseTestParticipant', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    store.clear();
    store.set(PROGRESS, { isTestData: true });
    store.set(RATED, { isTestData: true });
    store.set(NOT_RATED, { isTestData: true });
    store.set(OWN_ANSWER, { statementId: 's1', userId: 'u1', isTestData: true });
    store.set(OTHER_ANSWER, { statementId: 's1', userId: 'u2', isTestData: true });
  });

  it('releases only this participant, and only the question they acted on', async () => {
    await releaseTestParticipant(survey(false), 'u1', 'q1');

    expect(releasedPaths()).toEqual([PROGRESS, RATED, OWN_ANSWER].sort());
    expect(mockCommit).toHaveBeenCalledTimes(1);
  });

  it('keeps everyone as test data while test mode is still on', async () => {
    await releaseTestParticipant(survey(true), 'u1', 'q1');

    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('costs no read on a survey that was never in test mode', async () => {
    await releaseTestParticipant(survey(undefined), 'u1', 'q1');

    expect(mockGetDoc).not.toHaveBeenCalled();
  });

  it('ignores a question that is not part of the survey', async () => {
    await releaseTestParticipant(survey(false), 'u1', 'other');

    expect(mockGetDoc).not.toHaveBeenCalled();
  });

  it('leaves a participant who was never test data alone', async () => {
    store.set(PROGRESS, {});

    await releaseTestParticipant(survey(false), 'u1', 'q1');

    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('logs a failure instead of failing the rating that was already saved', async () => {
    mockCommit.mockRejectedValueOnce(new Error('offline'));

    await expect(releaseTestParticipant(survey(false), 'u1', 'q1')).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('by id: does nothing without a survey id, and releases with one', async () => {
    await releaseTestParticipantById(undefined, 'u1', 'q1');
    expect(getSurveyById).not.toHaveBeenCalled();

    jest.mocked(getSurveyById).mockResolvedValue(survey(false));
    await releaseTestParticipantById('s1', 'u1', 'q1');
    expect(mockCommit).toHaveBeenCalledTimes(1);
  });
});
