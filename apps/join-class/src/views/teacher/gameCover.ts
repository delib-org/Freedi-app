import m from 'mithril';

/**
 * The cover of a game: a picture drawn in CSS that says which kind of game it is before the words
 * do. The needs game has the students' three shapes on their night sky; today's game has two
 * people talking on plum; the roles and budget game, which is not built yet, has coins.
 * Decoration only: the kind is always also written.
 */

export type CoverKind = 'needs' | 'classic' | 'budget';
export type CoverSize = 'small' | 'medium' | 'large';

const SHAPES: Record<CoverKind, readonly string[]> = {
	needs: ['orb', 'square', 'diamond'],
	classic: ['speech-a', 'speech-b'],
	budget: ['coin-l', 'coin-m', 'coin-s'],
};

export function renderCover(kind: CoverKind, size: CoverSize = 'medium'): m.Vnode {
	return m(
		`span.game-cover.game-cover--${kind}.game-cover--${size}`,
		{ 'aria-hidden': 'true' },
		SHAPES[kind].map((shape) => m(`span.game-cover__shape.game-cover__shape--${shape}`)),
	);
}
