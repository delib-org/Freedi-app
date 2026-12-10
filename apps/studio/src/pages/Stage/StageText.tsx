import { useEffect, useState, type FC } from 'react';
import clsx from 'clsx';
import styles from './StageText.module.scss';

/**
 * StageText — a stage's own words ("What we learned", the processing note, the
 * skip reason). Content, not a control: larger type with a line at its side and
 * no box. A manager presses the text to write in place; it is saved once, when
 * the field is left, never per keystroke. A viewer only reads.
 */

export interface StageTextProps {
	value: string | undefined;
	/** Who may write in place. */
	editable: boolean;
	/** Shown (and pressable) when there is no text yet; already translated. */
	prompt: string;
	/** Accessible name of the field while it is open; already translated. */
	label: string;
	/** Called with the trimmed text, only when it changed. An empty string clears it. */
	onCommit: (next: string) => void;
	maxLength?: number;
	/** The prompt leads the screen (a closed stage with nothing learned yet). */
	prominent?: boolean;
	/** Opens straight into the field. */
	autoEdit?: boolean;
	className?: string;
}

const StageText: FC<StageTextProps> = ({
	value,
	editable,
	prompt,
	label,
	onCommit,
	maxLength,
	prominent = false,
	autoEdit = false,
	className,
}) => {
	const text = value ?? '';
	const [editing, setEditing] = useState(autoEdit && editable);
	const [draft, setDraft] = useState(text);

	useEffect(() => {
		if (!editing) setDraft(text);
	}, [text, editing]);

	const commit = () => {
		setEditing(false);
		const next = draft.trim();
		if (next !== text.trim()) onCommit(next);
	};

	if (editing) {
		return (
			<textarea
				className={clsx(styles.field, className)}
				aria-label={label}
				value={draft}
				maxLength={maxLength}
				rows={Math.max(2, draft.split('\n').length)}
				dir="auto"
				autoFocus
				onChange={(event) => setDraft(event.target.value)}
				onBlur={commit}
				onKeyDown={(event) => {
					if (event.key === 'Escape') {
						setDraft(text);
						setEditing(false);
					}
					if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) commit();
				}}
			/>
		);
	}

	if (!text) {
		if (!editable) return null;

		return (
			<button
				type="button"
				className={clsx(styles.prompt, prominent && styles.prominent, className)}
				onClick={() => setEditing(true)}
			>
				{prompt}
			</button>
		);
	}

	return editable ? (
		<button
			type="button"
			className={clsx(styles.text, styles.pressable, className)}
			aria-label={`${label}: ${text}`}
			onClick={() => setEditing(true)}
			dir="auto"
		>
			{text}
		</button>
	) : (
		<p className={clsx(styles.text, className)} dir="auto">
			{text}
		</p>
	);
};

export default StageText;
