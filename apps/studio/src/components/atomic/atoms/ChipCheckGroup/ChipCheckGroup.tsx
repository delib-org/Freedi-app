import React from 'react';
import clsx from 'clsx';

/**
 * ChipCheckGroup atom — several choices of ONE question, any number ticked
 * (the tools of a stage). A `role="group"` of real checkboxes drawn as chips
 * over `.chip-check` (styles/atoms/_chip-check.scss): Tab moves between them,
 * Space ticks. A `locked` option stays ticked and cannot be cleared (an
 * activity still runs on it); its reason is read as the chip's description.
 */

export interface ChipCheckOption<Id extends string = string> {
	id: Id;
	label: string;
	/** Leading glyph, hidden from assistive tech. */
	glyph?: string;
	/** Ticked and not clearable; the text says why (already translated). */
	lockedReason?: string;
}

export interface ChipCheckGroupProps<Id extends string = string> {
	options: ChipCheckOption<Id>[];
	/** The ticked ids. */
	value: readonly Id[];
	onChange: (id: Id, on: boolean) => void;
	/** Accessible name of the group (already translated). */
	ariaLabel?: string;
	/** Id of an element that names the group, when the label is visible. */
	ariaLabelledBy?: string;
	disabled?: boolean;
	className?: string;
}

function ChipCheckGroup<Id extends string = string>({
	options,
	value,
	onChange,
	ariaLabel,
	ariaLabelledBy,
	disabled = false,
	className,
}: ChipCheckGroupProps<Id>) {
	const groupId = React.useId();

	return (
		<div
			role="group"
			aria-label={ariaLabel}
			aria-labelledby={ariaLabelledBy}
			className={clsx('chip-check', className)}
		>
			{options.map((option) => {
				const locked = option.lockedReason !== undefined;
				const checked = locked || value.includes(option.id);
				const inactive = disabled || locked;
				const reasonId = `${groupId}-${option.id}-reason`;

				return (
					<React.Fragment key={option.id}>
						<label
							className={clsx(
								'chip-check__chip',
								checked && 'chip-check__chip--checked',
								inactive && 'chip-check__chip--disabled',
							)}
							title={option.lockedReason}
						>
							<input
								type="checkbox"
								className="chip-check__input"
								checked={checked}
								disabled={inactive}
								aria-describedby={locked ? reasonId : undefined}
								onChange={(event) => {
									if (!inactive) onChange(option.id, event.target.checked);
								}}
							/>
							{option.glyph && (
								<span className="chip-check__glyph" aria-hidden="true">
									{option.glyph}
								</span>
							)}
							<span className="chip-check__label">{option.label}</span>
						</label>
						{locked && (
							<span id={reasonId} className="chip-check__reason">
								{option.lockedReason}
							</span>
						)}
					</React.Fragment>
				);
			})}
		</div>
	);
}

export default ChipCheckGroup;
