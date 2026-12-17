import type { ReactNode } from 'react';

/** Small stroke glyphs on currentColor (Studio house style), decorative only. */
function Glyph({ children }: { children: ReactNode }) {
	return (
		<svg
			viewBox="0 0 24 24"
			width="1em"
			height="1em"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			focusable="false"
		>
			{children}
		</svg>
	);
}

export const PencilIcon = () => (
	<Glyph>
		<path d="M4 20h4L19 9l-4-4L4 16v4z" />
		<path d="M13.5 6.5l4 4" />
	</Glyph>
);

export const TrashIcon = () => (
	<Glyph>
		<path d="M4 7h16M10 11v6M14 11v6" />
		<path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
	</Glyph>
);

export const RestoreIcon = () => (
	<Glyph>
		<path d="M4 12a8 8 0 1 0 2.6-5.9" />
		<path d="M4 4v5h5" />
	</Glyph>
);

export const ArchiveIcon = () => (
	<Glyph>
		<rect x="3" y="4" width="18" height="4" rx="1" />
		<path d="M5 8v11h14V8M10 12h4" />
	</Glyph>
);
