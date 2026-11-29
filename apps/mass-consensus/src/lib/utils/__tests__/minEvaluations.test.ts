import {
  getEffectiveMinEvaluations,
  getRequiredRatingsToAnnounce,
  isContributorOnlyMode,
} from '../minEvaluations';

const base = {
  minEvaluationsPerQuestion: 5,
  availableOptionsCount: 6,
  userSolutionCount: 0,
  evaluatedCount: 0,
};

describe('minEvaluations', () => {
  it('uses the configured minimum when enough options exist', () => {
    expect(getEffectiveMinEvaluations(base)).toBe(5);
  });

  it('clamps to the options the participant can rate (own answers excluded)', () => {
    expect(getEffectiveMinEvaluations({ ...base, userSolutionCount: 4 })).toBe(2);
  });

  it('falls back to the raw minimum when nothing is known', () => {
    expect(getEffectiveMinEvaluations({ ...base, availableOptionsCount: 0 })).toBe(5);
  });

  it('uses the evaluated count as the bound when evaluatable is unknown', () => {
    expect(
      getEffectiveMinEvaluations({ ...base, availableOptionsCount: 2, userSolutionCount: 2, evaluatedCount: 1 })
    ).toBe(1);
  });

  it('detects contributor-only mode', () => {
    expect(isContributorOnlyMode(2, 2)).toBe(true);
    expect(isContributorOnlyMode(2, 0)).toBe(false);
    expect(isContributorOnlyMode(0, 0)).toBe(false);
  });

  describe('getRequiredRatingsToAnnounce', () => {
    it('announces the clamped minimum', () => {
      expect(getRequiredRatingsToAnnounce({ ...base, allowSkipping: false })).toBe(5);
      expect(getRequiredRatingsToAnnounce({ ...base, availableOptionsCount: 3, allowSkipping: false })).toBe(3);
    });

    it('announces nothing when skipping is allowed', () => {
      expect(getRequiredRatingsToAnnounce({ ...base, allowSkipping: true })).toBe(0);
    });

    it('announces nothing when the minimum is 0', () => {
      expect(getRequiredRatingsToAnnounce({ ...base, minEvaluationsPerQuestion: 0, allowSkipping: false })).toBe(0);
    });

    it('announces nothing in contributor-only mode', () => {
      expect(
        getRequiredRatingsToAnnounce({ ...base, availableOptionsCount: 2, userSolutionCount: 2, allowSkipping: false })
      ).toBe(0);
    });
  });
});
