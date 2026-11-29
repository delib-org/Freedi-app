import {
  getWarmTargets,
  resetWarmThrottle,
  resolvePrepareEndpoint,
  warmCloudFunctions,
  WARM_THROTTLE_MS,
} from '../warmCloudFunctions';

const SIMILAR = 'https://me-west1-p.cloudfunctions.net/findSimilarStatements';
const PREPARE = 'https://me-west1-p.cloudfunctions.net/prepareSuggestion';
const MERGE = 'https://me-west1-p.cloudfunctions.net/mergeStatements';

describe('resolvePrepareEndpoint', () => {
  it('prefers the explicit prepare endpoint', () => {
    expect(
      resolvePrepareEndpoint({ PREPARE_SUGGESTION_ENDPOINT: 'https://x/prep', CHECK_SIMILARITIES_ENDPOINT: SIMILAR })
    ).toBe('https://x/prep');
  });

  it('derives it from the similarity endpoint', () => {
    expect(resolvePrepareEndpoint({ CHECK_SIMILARITIES_ENDPOINT: SIMILAR })).toBe(PREPARE);
    expect(
      resolvePrepareEndpoint({ CHECK_SIMILARITIES_ENDPOINT: 'https://h/checkForSimilarStatements' })
    ).toBe('https://h/prepareSuggestion');
  });

  it('is undefined when nothing is configured', () => {
    expect(resolvePrepareEndpoint({})).toBeUndefined();
  });
});

describe('getWarmTargets', () => {
  it('lists prepare then merge', () => {
    expect(getWarmTargets({ CHECK_SIMILARITIES_ENDPOINT: SIMILAR, MERGE_STATEMENTS_ENDPOINT: MERGE })).toEqual([
      PREPARE,
      MERGE,
    ]);
  });

  it('skips endpoints that are not configured', () => {
    expect(getWarmTargets({ MERGE_STATEMENTS_ENDPOINT: MERGE })).toEqual([MERGE]);
    expect(getWarmTargets({})).toEqual([]);
  });
});

describe('warmCloudFunctions', () => {
  beforeEach(() => {
    resetWarmThrottle();
  });

  it('sends one token-less GET to each endpoint', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response('', { status: 401 }));

    const warmed = await warmCloudFunctions([PREPARE, MERGE], { fetchImpl, now: 1_000_000 });

    expect(warmed).toEqual([PREPARE, MERGE]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(PREPARE);
    expect(init.method).toBe('GET');
    expect(init.headers).toBeUndefined();
  });

  it('does not ping the same endpoint twice within the throttle window', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response(''));
    const start = 1_000_000;

    await warmCloudFunctions([PREPARE], { fetchImpl, now: start });
    const second = await warmCloudFunctions([PREPARE], { fetchImpl, now: start + WARM_THROTTLE_MS - 1 });
    const third = await warmCloudFunctions([PREPARE], { fetchImpl, now: start + WARM_THROTTLE_MS });

    expect(second).toEqual([]);
    expect(third).toEqual([PREPARE]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('never throws when a ping fails or times out', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new Error('aborted'));

    await expect(warmCloudFunctions([PREPARE, MERGE], { fetchImpl, now: 1_000_000 })).resolves.toEqual([
      PREPARE,
      MERGE,
    ]);
  });
});
