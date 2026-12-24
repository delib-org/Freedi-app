import m from 'mithril';

/**
 * The cover of a game: a picture drawn in CSS that says which kind of game it is before the words
 * do. The needs game has the students' three shapes on their night sky; today's game has two
 * people talking on plum; the roles and budget game, which is not built yet, has coins.
 * Decoration only: the kind is always also written.
 *
 * A teacher's plan may wear an AI picture instead (`cover.url`, made from its question): it fills
 * the same box and the shapes give way. `cover.busy` marks a picture being made.
 */

export type CoverKind = 'needs' | 'classic' | 'budget';
export type CoverSize = 'small' | 'medium' | 'large';

export interface CoverImage {
	url?: string;
	busy?: boolean;
}

const SHAPES: Record<CoverKind, readonly string[]> = {
	needs: ['orb', 'square', 'diamond'],
	classic: ['speech-a', 'speech-b'],
	budget: ['coin-l', 'coin-m', 'coin-s'],
};

export function renderCover(
	kind: CoverKind,
	size: CoverSize = 'medium',
	cover?: CoverImage,
): m.Vnode {
	const busy = cover?.busy === true;
	const painted = Boolean(cover?.url);

	return m(
		`span.game-cover.game-cover--${kind}.game-cover--${size}`,
		{
			class: [painted ? 'game-cover--picture' : '', busy ? 'game-cover--busy' : '']
				.join(' ')
				.trim(),
			'aria-hidden': 'true',
		},
		[
			painted
				? m('img.game-cover__picture', {
						src: cover?.url,
						alt: '',
						loading: 'lazy',
						decoding: 'async',
					})
				: SHAPES[kind].map((shape) => m(`span.game-cover__shape.game-cover__shape--${shape}`)),
		],
	);
}
