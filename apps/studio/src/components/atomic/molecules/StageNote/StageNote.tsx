import React from 'react';
import clsx from 'clsx';

/**
 * StageNote molecule — one quiet line with at most one action, over
 * `.stage-note` (styles/molecules/_stage-note.scss). It says a stage and what
 * it holds disagree (a mismatch), that a source is no longer valid, or that an
 * activity is gone. It never blocks and never changes anything by itself.
 *
 * Information first: a glyph in meta ink, a sentence in body ink, no wash and
 * no warning colour. `role="status"` so a change is announced politely.
 */

export interface StageNoteProps {
	/** The sentence, already translated. */
	children: React.ReactNode;
	/** The flat button beside the sentence, already translated. */
	actionLabel?: string;
	onAction?: () => void;
	/** Names the kind for tests and styling hooks (`.stage-note--mismatch`). */
	kind?: 'mismatch' | 'source' | 'missing';
	/** Hides the action while the person may only read. */
	readOnly?: boolean;
	className?: string;
}

const StageNote: React.FC<StageNoteProps> = ({
	children,
	actionLabel,
	onAction,
	kind,
	readOnly = false,
	className,
}) => (
	<div className={clsx('stage-note', kind && `stage-note--${kind}`, className)} role="status">
		<span className="stage-note__glyph" aria-hidden="true">
			ⓘ
		</span>
		<span className="stage-note__text">{children}</span>
		{actionLabel && onAction && !readOnly && (
			<button type="button" className="stage-note__action" onClick={onAction}>
				{actionLabel}
			</button>
		)}
	</div>
);

export default StageNote;
