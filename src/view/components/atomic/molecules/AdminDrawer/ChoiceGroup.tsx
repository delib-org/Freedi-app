import { KeyboardEvent, useRef } from 'react';
import clsx from 'clsx';
import { Check, type LucideIcon } from 'lucide-react';

const ICON_SIZE = 18;

export interface Choice<T extends string> {
	value: T;
	/** Translated name, always shown. */
	label: string;
	icon?: LucideIcon;
}

export type ChoiceGroupLayout = 'list' | 'segmented';

export interface ChoiceGroupProps<T extends string> {
	choices: ReadonlyArray<Choice<T>>;
	/** The chosen value; null when the stored value is none of the choices. */
	value: T | null;
	onChange: (value: T) => void;
	/** id of the visible setting name that labels the group. */
	labelledBy?: string;
	/** Used when there is no visible name to point at. */
	ariaLabel?: string;
	layout?: ChoiceGroupLayout;
}

const NEXT_KEYS = ['ArrowDown', 'ArrowRight'];
const PREVIOUS_KEYS = ['ArrowUp', 'ArrowLeft'];

/** Index the arrow key moves focus to, wrapping at both ends; null for other keys. */
export function nextChoiceIndex(
	key: string,
	current: number,
	count: number,
	isRtl: boolean,
): number | null {
	const flip = isRtl && (key === 'ArrowLeft' || key === 'ArrowRight');
	const forward = NEXT_KEYS.includes(key) !== flip;
	if (!NEXT_KEYS.includes(key) && !PREVIOUS_KEYS.includes(key)) return null;

	return (current + (forward ? 1 : -1) + count) % count;
}

/**
 * One question with named choices, one of them chosen: icon and name on every
 * choice, a check on the chosen one. One Tab stop; arrows move between the
 * choices and Enter or Space picks one, so moving through a list never saves
 * a setting by accident. Styles: the `choice-group` molecule.
 */
function ChoiceGroup<T extends string>({
	choices,
	value,
	onChange,
	labelledBy,
	ariaLabel,
	layout = 'list',
}: ChoiceGroupProps<T>) {
	const refs = useRef<Array<HTMLButtonElement | null>>([]);
	const chosenIndex = choices.findIndex((choice) => choice.value === value);
	const tabStop = chosenIndex >= 0 ? chosenIndex : 0;

	function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number): void {
		const isRtl = getComputedStyle(e.currentTarget).direction === 'rtl';
		const next = nextChoiceIndex(e.key, index, choices.length, isRtl);
		if (next === null) return;
		e.preventDefault();
		refs.current[next]?.focus();
	}

	return (
		<div
			className={clsx('choice-group', layout !== 'list' && `choice-group--${layout}`)}
			role="radiogroup"
			aria-labelledby={labelledBy}
			aria-label={labelledBy ? undefined : ariaLabel}
		>
			{choices.map((choice, index) => {
				const chosen = index === chosenIndex;
				const Icon = choice.icon;

				return (
					<button
						key={choice.value}
						ref={(el) => {
							refs.current[index] = el;
						}}
						type="button"
						role="radio"
						aria-checked={chosen}
						tabIndex={index === tabStop ? 0 : -1}
						className={clsx('choice-group__choice', chosen && 'choice-group__choice--chosen')}
						onClick={() => onChange(choice.value)}
						onKeyDown={(e) => onKeyDown(e, index)}
					>
						{Icon && <Icon className="choice-group__icon" size={ICON_SIZE} aria-hidden />}
						<span className="choice-group__label">{choice.label}</span>
						{chosen && layout !== 'segmented' && (
							<Check className="choice-group__check" size={ICON_SIZE} aria-hidden />
						)}
					</button>
				);
			})}
		</div>
	);
}

export default ChoiceGroup;
