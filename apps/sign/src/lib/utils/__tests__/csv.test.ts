import { csvCell } from '../csv';

describe('csvCell', () => {
  it.each([
    ['=HYPERLINK("x")', `"'=HYPERLINK(""x"")"`],
    ['@sum', "'@sum"],
    ['+cmd', "'+cmd"],
    ['- a list item', "'- a list item"],
    ['-0.5', '-0.5'],
    ['+12%', '+12%'],
    ['a, b', '"a, b"'],
    ['plain', 'plain'],
  ])('%s', (value, cell) => {
    expect(csvCell(value)).toBe(cell);
  });

  it('writes numbers and booleans as they are', () => {
    expect(csvCell(-3)).toBe('-3');
    expect(csvCell(true)).toBe('true');
  });
});
