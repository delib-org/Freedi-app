import React, { useRef } from 'react';
import clsx from 'clsx';

/**
 * ChoiceGroup atom — choices of ONE question (purpose, outcome, tool) as a
 * radiogroup over the shared `.segmented-control` with the wrapping modifier
 * `.segmented-control--wrap` (styles/atoms/_choice-group.scss). Labels wrap
 * instead of scrolling; the chosen one is solid.
 *
 * Keyboard: arrows move and choose, Home / End jump, roving tabindex. With
 * nothing chosen yet the first option is the tab stop.
 */

export interface ChoiceOption<Id extends string = string> {
	id: Id;
	label: string;
	/** Leading glyph, hidden from assistive tech. */
	glyph?: string;
	disabled?: boolean;
}

export interface ChoiceGroupProps<Id extends string = string> {
	options: ChoiceOption<Id>[];
	/** The chosen id, or null when nothing is chosen yet. */
	value: Id | null;
	onChange: (id: Id) => void;
	/** Accessible name of the group (already translated). */
	ariaLabel?: string;
	/** Id of an element that names the group, when the label is visible. */
	ariaLabelledBy?: string;
	disabled?: boolean;
	className?: string;
}

function ChoiceGroup<Id extends string = string>({
	options,
	value,
	onChange,
	ariaLabel,
	ariaLabelledBy,
	disabled = false,
	className,
}: ChoiceGroupProps<Id>) {
	const groupRef = useRef<HTMLDivElement>(null);
	const enabled = options.filter((option) => !option.disabled);
	const tabStopId = value ?? enabled[0]?.id ?? null;

	const move = (from: number, step: number) => {
		if (enabled.length === 0) return;
		const current = enabled.findIndex((option) => option.id === options[from].id);
		const next = enabled[(current + step + enabled.length) % enabled.length];
		onChange(next.id);
		const index = options.findIndex((option) => option.id === next.id);
		groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[index]?.focus();
	};

	const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
		const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
		const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
		if (!forward && !backward && event.key !== 'Home' && event.key !== 'End') return;
		event.preventDefault();
		if (forward) move(index, 1);
		else if (backward) move(index, -1);
		else if (event.key === 'Home')
			move(
				options.findIndex((o) => o.id === enabled[0]?.id),
				0,
			);
		else
			move(
				options.findIndex((o) => o.id === enabled[enabled.length - 1]?.id),
				0,
			);
	};

	return (
		<div
			ref={groupRef}
			role="radiogroup"
			aria-label={ariaLabel}
			aria-labelledby={ariaLabelledBy}
			className={clsx('segmented-control', 'segmented-control--wrap', className)}
		>
			{options.map((option, index) => {
				const checked = option.id === value;

				return (
					<button
						key={option.id}
						type="button"
						role="radio"
						aria-checked={checked}
						tabIndex={option.id === tabStopId ? 0 : -1}
						disabled={disabled || option.disabled}
						className={clsx(
							'segmented-control__segment',
							checked && 'segmented-control__segment--active',
						)}
						onClick={() => onChange(option.id)}
						onKeyDown={(event) => handleKeyDown(event, index)}
					>
						{option.glyph && <span aria-hidden="true">{option.glyph}</span>}
						{option.label}
					</button>
				);
			})}
		</div>
	);
}

export default ChoiceGroup;
