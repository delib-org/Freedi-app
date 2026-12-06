import React, { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import styles from './PopMenu.module.scss';

/**
 * PopMenu molecule — a menu that opens on tap and closes on a second tap, on a
 * press anywhere else and on Escape (focus returns to its button). Arrows move
 * between the items. One look for the button: a flat pill (a word, e.g. the
 * state of a stage) or the round `⋯`.
 *
 * Layout and look: PopMenu.module.scss (tokens only, calm motion, none under
 * reduced motion).
 */

export interface PopMenuItem {
	id: string;
	/** Already translated. */
	label: string;
	onSelect: () => void;
	/** The choice that is current (a state menu): marked, not hidden. */
	current?: boolean;
	disabled?: boolean;
}

export interface PopMenuProps {
	items: PopMenuItem[];
	/** Accessible name of the button and of the list; already translated. */
	ariaLabel: string;
	/** What the button shows: `⋯` by default, or a word with a glyph. */
	trigger?: React.ReactNode;
	variant?: 'dots' | 'pill';
	className?: string;
}

const PopMenu: React.FC<PopMenuProps> = ({
	items,
	ariaLabel,
	trigger = '⋯',
	variant = 'dots',
	className,
}) => {
	const [open, setOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		if (!open) return undefined;
		const handlePress = (event: PointerEvent) => {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
		};
		document.addEventListener('pointerdown', handlePress);

		return () => document.removeEventListener('pointerdown', handlePress);
	}, [open]);

	// A menu of states marks the current one; a menu of actions does not.
	const isChoice = items.some((item) => item.current !== undefined);

	const buttons = () =>
		Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? []);

	const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		if (event.key === 'Escape' && open) {
			event.stopPropagation();
			setOpen(false);
			buttonRef.current?.focus();

			return;
		}
		if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
		event.preventDefault();
		if (!open) {
			setOpen(true);

			return;
		}
		const list = buttons();
		const current = list.findIndex((button) => button === document.activeElement);
		const step = event.key === 'ArrowDown' ? 1 : -1;
		list[(current + step + list.length) % list.length]?.focus();
	};

	return (
		<div ref={rootRef} className={clsx(styles.root, className)} onKeyDown={handleKeyDown}>
			<button
				ref={buttonRef}
				type="button"
				className={clsx(styles.button, variant === 'pill' ? styles.pill : styles.dots)}
				aria-haspopup="menu"
				aria-expanded={open}
				aria-label={ariaLabel}
				onClick={() => setOpen((value) => !value)}
			>
				{trigger}
			</button>
			{open && (
				<div className={styles.list} role="menu" aria-label={ariaLabel}>
					{items.map((item) => (
						<button
							key={item.id}
							type="button"
							role={isChoice ? 'menuitemradio' : 'menuitem'}
							aria-checked={isChoice ? (item.current ?? false) : undefined}
							disabled={item.disabled}
							className={clsx(styles.item, item.current && styles.current)}
							onClick={() => {
								setOpen(false);
								item.onSelect();
							}}
						>
							<span className={styles.check} aria-hidden="true">
								{item.current ? '✓' : ''}
							</span>
							{item.label}
						</button>
					))}
				</div>
			)}
		</div>
	);
};

export default PopMenu;
