import { Statement } from '@freedi/shared-types';
import { appendNewSolutions } from '../mergeSolutions';

const option = (statementId: string): Statement =>
  ({ statementId, statement: statementId } as Statement);

describe('appendNewSolutions', () => {
  it('keeps every card already shown when the fresh batch leaves out rated ones', () => {
    const shown = ['a', 'b', 'c', 'd', 'e'].map(option);
    const freshBatch = ['d', 'e'].map(option);

    const result = appendNewSolutions(shown, freshBatch);

    expect(result.map((s) => s.statementId)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('returns the same array when nothing is new, so React skips a re-render', () => {
    const shown = ['a', 'b'].map(option);

    expect(appendNewSolutions(shown, [option('b')])).toBe(shown);
  });

  it('appends only options not shown yet, after the current ones', () => {
    const shown = ['a', 'b'].map(option);
    const freshBatch = ['b', 'f', 'g'].map(option);

    expect(appendNewSolutions(shown, freshBatch).map((s) => s.statementId)).toEqual([
      'a',
      'b',
      'f',
      'g',
    ]);
  });

  it('fills an empty list', () => {
    expect(appendNewSolutions([], [option('a')]).map((s) => s.statementId)).toEqual(['a']);
  });
});
