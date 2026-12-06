import React, { useState } from 'react';
import clsx from 'clsx';
import {
	PROCESS_TOOL_REGISTRY,
	type KeyNumberSource,
	type ProcessTool,
} from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { PROCESS_TOOL_GLYPHS } from '@/process/toolGlyphs';
import { FactIcon } from '../FactIcon';

/**
 * KeyNumber atom — one headline number with its caption, over `.key-number`
 * (styles/atoms/_key-number.scss). Information, not a control.
 *
 * Where the number comes from is always shown, by a glyph and a line, never by
 * colour alone:
 *  - live:  the tool's icon after the caption; popup "Updates from {tool}".
 *           The caption of a live number is an i18n key and is translated here.
 *  - typed: a pencil after the caption; popup "Typed by hand". A manager sees a
 *           dotted underline under the value and may press it to edit in place
 *           (saved on leaving the field).
 * While live numbers load, the value is "–" in a slot of the same size.
 */

export interface KeyNumberProps {
	value: number;
	caption: string;
	source: KeyNumberSource;
	/** The tool a live number is read from. */
	tool?: ProcessTool;
	/** A typed number the viewer may edit in place; needs `onChange`. */
	editable?: boolean;
	/** Called with the new value when an edit is committed (and changed). */
	onChange?: (value: number) => void;
	loading?: boolean;
	className?: string;
}

const LOADING_VALUE = '–';

const KeyNumber: React.FC<KeyNumberProps> = ({
	value,
	caption,
	source,
	tool,
	editable = false,
	onChange,
	loading = false,
	className,
}) => {
	const { t, tWithParams } = useTranslation();
	const [editing, setEditing] = useState(false);
	const canEdit = editable && source === 'typed' && Boolean(onChange);
	const captionText = source === 'live' ? t(caption) : caption;

	const commit = (raw: string) => {
		setEditing(false);
		const next = Number(raw);
		if (raw.trim() === '' || !Number.isFinite(next) || next === value) return;
		onChange?.(next);
	};

	const mark =
		source === 'live' ? (
			<FactIcon
				glyph={tool ? PROCESS_TOOL_GLYPHS[tool] : '●'}
				label={tWithParams('Updates from {{tool}}', {
					tool: tool
						? PROCESS_TOOL_REGISTRY[tool].appName || t(PROCESS_TOOL_REGISTRY[tool].labelKey)
						: '',
				})}
			/>
		) : (
			<FactIcon glyph="✎" label={t('Typed by hand')} />
		);

	return (
		<div
			className={clsx(
				'key-number',
				`key-number--${source}`,
				canEdit && 'key-number--editable',
				loading && 'key-number--loading',
				className,
			)}
			aria-busy={loading || undefined}
		>
			{editing ? (
				<input
					className="key-number__input"
					type="number"
					inputMode="numeric"
					aria-label={captionText}
					defaultValue={value}
					autoFocus
					onBlur={(event) => commit(event.currentTarget.value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter') commit(event.currentTarget.value);
						if (event.key === 'Escape') setEditing(false);
					}}
				/>
			) : canEdit ? (
				<button type="button" className="key-number__value" onClick={() => setEditing(true)}>
					{loading ? LOADING_VALUE : String(value)}
				</button>
			) : (
				<span className="key-number__value">{loading ? LOADING_VALUE : String(value)}</span>
			)}
			<span className="key-number__caption">
				<bdi>{captionText}</bdi>
				{mark}
			</span>
		</div>
	);
};

export default KeyNumber;
