import { getReadMarksId, readMarksSpaceOf, readMarksToDrop } from '../models/readMarks/ReadMarks';

describe('readMarksSpaceOf', () => {
	it('names the space of anything below the top', () => {
		expect(readMarksSpaceOf({ statementId: 'a', parentId: 'q', topParentId: 'space' })).toBe('space');
	});

	it.each([
		['its own top', { statementId: 's', parentId: 'top', topParentId: 's' }],
		['an old root that names itself', { statementId: 's', topParentId: 's' }],
		['a root stamped with the word top', { statementId: 's', parentId: 'top', topParentId: 'top' }],
		['a statement with no top', { statementId: 's', parentId: 'q' }],
	])('is undefined for %s', (_, place) => {
		expect(readMarksSpaceOf(place)).toBeUndefined();
	});
});

describe('readMarksToDrop', () => {
	const seen = { a: { count: 1, at: 30 }, b: { count: 1, at: 10 }, c: { count: 1, at: 20 } };

	it('drops nothing under the cap', () => {
		expect(readMarksToDrop(seen, 'd', 4)).toEqual([]);
	});

	it('drops the oldest to make room', () => {
		expect(readMarksToDrop(seen, 'd', 3)).toEqual(['b']);
		expect(readMarksToDrop(seen, 'd', 2)).toEqual(['b', 'c']);
	});

	it('needs no room for a mark that is already there', () => {
		expect(readMarksToDrop(seen, 'b', 3)).toEqual([]);
	});
});

it('ids a document by person and space', () => {
	expect(getReadMarksId('me', 'space')).toBe('me--space');
});
