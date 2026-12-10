import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/react';

/**
 * The `[⋯]` menu of one row of the path (edit, move, skip, remove). Opens on
 * tap and closes on a second tap, on a press anywhere else and on Escape
 * (focus returns to the button). Arrows move between the items.
 * Part of `.stage-row` (styles/molecules/_stage-row.scss).
 */

export interface StageRowMenuItem {
	id: string;
	/** Already translated. */
	label: string;
	onSelect: () => void;
	disabled?: boolean;
}

export interface StageRowMenuProps {
	items: StageRowMenuItem[];
	/** Accessible name of the button, e.g. the row's stage name. */
	label: string;
}

const StageRowMenu: React.FC<StageRowMenuProps> = ({ items, label }) => {
	const { t } = useTranslation();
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
		const buttons = Array.from(
			rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ??
				[],
		);
		const current = buttons.findIndex((button) => button === document.activeElement);
		const step = event.key === 'ArrowDown' ? 1 : -1;
		buttons[(current + step + buttons.length) % buttons.length]?.focus();
	};

	return (
		<div ref={rootRef} className="stage-row__menu" onKeyDown={handleKeyDown}>
			<button
				ref={buttonRef}
				type="button"
				className="stage-row__menu-button"
				aria-haspopup="menu"
				aria-expanded={open}
				aria-label={`${t('More actions')}: ${label}`}
				onClick={() => setOpen((value) => !value)}
			>
				⋯
			</button>
			{open && (
				<div className="stage-row__menu-list" role="menu" aria-label={t('More actions')}>
					{items.map((item) => (
						<button
							key={item.id}
							type="button"
							role="menuitem"
							className="stage-row__menu-item"
							disabled={item.disabled}
							onClick={() => {
								setOpen(false);
								item.onSelect();
							}}
						>
							{item.label}
						</button>
					))}
				</div>
			)}
		</div>
	);
};

export default StageRowMenu;
